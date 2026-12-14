package io.jenkins.plugins.pipelinegraphview.consoleview;

import edu.umd.cs.findbugs.annotations.CheckForNull;
import edu.umd.cs.findbugs.annotations.SuppressFBWarnings;
import hudson.Plugin;
import hudson.Util;
import hudson.console.AnnotatedLargeText;
import hudson.model.BallColor;
import hudson.model.Failure;
import hudson.model.Item;
import hudson.model.ParametersAction;
import hudson.model.ParametersDefinitionProperty;
import hudson.model.PasswordParameterValue;
import hudson.model.Queue;
import hudson.model.Result;
import hudson.security.Permission;
import hudson.util.HttpResponses;
import io.jenkins.plugins.pipelinegraphview.Messages;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewConfiguration;
import io.jenkins.plugins.pipelinegraphview.cards.RunDetailsItem;
import io.jenkins.plugins.pipelinegraphview.cards.items.ArtifactRunDetailsItem;
import io.jenkins.plugins.pipelinegraphview.cards.items.ChangesRunDetailsItem;
import io.jenkins.plugins.pipelinegraphview.cards.items.TestResultRunDetailsItem;
import io.jenkins.plugins.pipelinegraphview.livestate.LiveGraphCacheKey;
import io.jenkins.plugins.pipelinegraphview.livestate.LiveGraphRegistry;
import io.jenkins.plugins.pipelinegraphview.utils.EarlyConsoleText;
import io.jenkins.plugins.pipelinegraphview.utils.InputPermissions;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineGraph;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineGraphApi;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineGraphViewCache;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineJsonWriter;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineNodeUtil;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineStep;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineStepApi;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineStepList;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.concurrent.TimeUnit;
import jenkins.model.Jenkins;
import jenkins.model.Tab;
import net.sf.json.JSONObject;
import org.jenkinsci.plugins.pipeline.modeldefinition.actions.RestartDeclarativePipelineAction;
import org.jenkinsci.plugins.workflow.cps.CpsFlowExecution;
import org.jenkinsci.plugins.workflow.cps.replay.ReplayAction;
import org.jenkinsci.plugins.workflow.flow.FlowExecution;
import org.jenkinsci.plugins.workflow.graph.FlowNode;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.kohsuke.stapler.HttpResponse;
import org.kohsuke.stapler.StaplerRequest2;
import org.kohsuke.stapler.StaplerResponse2;
import org.kohsuke.stapler.WebMethod;
import org.kohsuke.stapler.bind.JavaScriptMethod;
import org.kohsuke.stapler.interceptor.RequirePOST;
import org.kohsuke.stapler.verb.GET;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class PipelineConsoleViewAction extends Tab {
    public static final String URL_NAME = "stages";
    public static final int CACHE_AGE = (int) TimeUnit.DAYS.toSeconds(1);

    private static final Logger logger = LoggerFactory.getLogger(PipelineConsoleViewAction.class);

    private final PipelineGraphApi graphApi;
    private final WorkflowRun run;
    private final PipelineStepApi stepApi;

    public PipelineConsoleViewAction(WorkflowRun target) {
        super(target);
        this.run = target;
        this.graphApi = new PipelineGraphApi(this.run);
        this.stepApi = new PipelineStepApi(this.run);
    }

    @Override
    public String getDisplayName() {
        return Messages.stages();
    }

    @Override
    public String getUrlName() {
        return URL_NAME;
    }

    // Legacy - leave in case we want to update a sub section of steps (e.g. if a stage is still
    // running).
    @GET
    @WebMethod(name = "steps")
    public void getSteps(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException, ServletException {
        run.checkPermission(Item.READ);
        String nodeId = req.getParameter("nodeId");
        if (nodeId == null) {
            HttpResponses.errorJSON("Error getting console text").generateResponse(req, rsp, null);
            return;
        }
        logger.debug("getSteps was passed nodeId '{}'.", nodeId);
        PipelineStepList steps = stepApi.getSteps(nodeId);
        rsp.setStatus(200);
        rsp.setContentType("application/json;charset=UTF-8");
        PipelineJsonWriter.writeWithInputPermissions(steps, run, rsp.getOutputStream());
    }

    // Return all steps to:
    // - reduce number of API calls
    // - remove dependency of getting list of stages in frontend.
    @GET
    @WebMethod(name = "allSteps")
    public void getAllSteps(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException, ServletException {
        run.checkPermission(Item.READ);
        rsp.setStatus(200);
        rsp.setContentType("application/json;charset=UTF-8");
        // Speculative: a cache hit always implies the run was complete when persisted.
        // Overwritten below if we fall through to the compute path.
        setCache(rsp, true);
        if (PipelineGraphViewCache.get().tryServeAllSteps(run, rsp.getOutputStream())) {
            return;
        }
        // Read before computing the steps: if a step is added meanwhile, the response may be newer
        // than its ETag, which only costs one more full response on the next poll. Reading it after
        // could tag older steps with a newer ETag, and the client would keep stale steps.
        // The same permissions go in the ETag and the response, so a change to them can't be hidden
        // behind a 304.
        Map<String, InputPermissions> permissions = InputPermissions.forCurrentUser(run);
        String etag = liveStepsEtag(permissions);
        if (etag != null && etag.equals(req.getHeader("If-None-Match"))) {
            setCache(rsp, false);
            rsp.setHeader("ETag", etag);
            rsp.setStatus(HttpServletResponse.SC_NOT_MODIFIED);
            return;
        }
        PipelineStepList steps = stepApi.getAllSteps();
        setCache(rsp, steps.runIsComplete);
        if (etag != null && !steps.runIsComplete) {
            rsp.setHeader("ETag", etag);
        }
        PipelineJsonWriter.writeWithInputPermissions(steps, permissions, rsp.getOutputStream());
    }

    /**
     * An ETag for the steps of an in-progress run, or {@code null} when there is no live state to
     * derive one from. It covers what the response depends on: the live state cache key, the run
     * (a recreated job can reuse the build number), the user and their permissions on the inputs
     * the run is waiting on, which can change while the graph doesn't.
     */
    @CheckForNull
    private String liveStepsEtag(Map<String, InputPermissions> permissions) {
        if (!run.isBuilding()) {
            return null;
        }
        LiveGraphCacheKey key = LiveGraphRegistry.get().cacheKey(run);
        if (key == null) {
            return null;
        }
        // Sorted copies, so the same state always gives the same string
        String value = run.getTimeInMillis()
                + "|" + key.version()
                + "|" + new TreeSet<>(key.pausedNodeIds())
                + "|" + Jenkins.getAuthentication2().getName()
                + "|" + new TreeMap<>(permissions);
        return "\"" + Util.getDigestOf(value) + "\"";
    }

    private void setCache(StaplerResponse2 rsp, boolean complete) {
        if (complete) {
            rsp.setHeader("Cache-Control", "private, immutable, max-age=" + CACHE_AGE);
        } else {
            rsp.setHeader("Cache-Control", "private, no-cache");
        }
    }

    @WebMethod(name = "earlyConsoleText")
    public void getEarlyConsoleText(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException {
        run.checkPermission(Item.READ);
        rsp.setContentType("text/html;charset=UTF-8");

        EarlyConsoleText ect = new EarlyConsoleText(run);
        boolean anyLogs = ect.writeHtmlTo(rsp.getOutputStream());
        if (!anyLogs) {
            rsp.setStatus(404);
            rsp.getOutputStream().write("No early console text found.".getBytes(StandardCharsets.UTF_8));
        }
    }

    @WebMethod(name = "log")
    @SuppressWarnings("ResultOfMethodCallIgnored")
    @SuppressFBWarnings(
            value = "RV_RETURN_VALUE_IGNORED",
            justification =
                    "Doesn't seem to matter in practice, docs aren't clear on how to handle and most places ignore it")
    public void getConsoleText(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException {
        run.checkPermission(Item.READ);
        String nodeId = req.getParameter("nodeId");

        rsp.setContentType("text/plain;charset=UTF-8");

        if (nodeId == null) {
            logger.error("'consoleText' was not passed 'nodeId'.");
            rsp.getWriter().write("Error getting console text\n");
            return;
        }
        logger.debug("getConsoleText was passed node id '{}'.", nodeId);
        // This will be a step, so return its log output.
        AnnotatedLargeText<? extends FlowNode> logText = getLogForNode(nodeId);
        String exceptionText = getNodeExceptionText(nodeId);
        if (logText != null || exceptionText != null) {
            if (logText != null) {
                logText.writeLogTo(0L, rsp.getOutputStream());
            }
            if (exceptionText != null) {
                rsp.getOutputStream().write(exceptionText.getBytes(StandardCharsets.UTF_8));
            }
            return;
        }

        // Potentially a stage, so get the log text for the stage.
        boolean foundLogs = false;
        PipelineStepList steps = stepApi.getSteps(nodeId);
        for (PipelineStep step : steps.steps) {
            logText = getLogForNode(step.id);
            if (logText != null) {
                foundLogs = true;
                logText.writeLogTo(0L, rsp.getOutputStream());
            }
            exceptionText = getNodeExceptionText(step.id);
            if (exceptionText != null) {
                if (!exceptionText.endsWith("\n")) {
                    exceptionText += "\n";
                }
                foundLogs = true;
                rsp.getOutputStream().write(exceptionText.getBytes(StandardCharsets.UTF_8));
            }
        }
        if (!foundLogs) {
            rsp.getWriter().write("No logs found\n");
        }
    }

    @GET
    @WebMethod(name = "consoleBuildOutput")
    @SuppressWarnings("ResultOfMethodCallIgnored")
    @SuppressFBWarnings(
            value = "RV_RETURN_VALUE_IGNORED",
            justification =
                    "Doesn't seem to matter in practice, docs aren't clear on how to handle and most places ignore it")
    public void getBuildConsole(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException {
        run.checkPermission(Item.READ);
        rsp.setContentType("text/html;charset=UTF-8");
        run.getLogText().writeHtmlTo(0L, rsp.getWriter());
    }

    @GET
    @WebMethod(name = "exceptionText")
    public HttpResponse getExceptionText(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException {
        run.checkPermission(Item.READ);
        String nodeId = req.getParameter("nodeId");
        if (nodeId == null) return HttpResponses.error(400, "missing ?nodeId");
        String exceptionText = getNodeExceptionText(nodeId);
        return HttpResponses.text(exceptionText != null ? exceptionText : "");
    }

    private AnnotatedLargeText<? extends FlowNode> getLogForNode(String nodeId) throws IOException {
        FlowExecution execution = run.getExecution();
        if (execution != null) {
            logger.debug("getLogForNode found execution.");
            return PipelineNodeUtil.getLogText(execution.getNode(nodeId));
        }
        return null;
    }

    protected String getNodeExceptionText(String nodeId) throws IOException {
        FlowExecution execution = run.getExecution();
        if (execution != null) {
            logger.debug("getNodeException found execution.");
            return PipelineNodeUtil.getExceptionText(execution.getNode(nodeId));
        }
        return null;
    }

    private boolean isUnhandledException(String nodeId) throws IOException {
        FlowExecution execution = run.getExecution();
        if (execution != null) {
            return PipelineNodeUtil.isUnhandledException(execution.getNode(nodeId));
        }
        return false;
    }

    private static long parseIntWithDefault(String s, long defaultValue) {
        try {
            logger.debug("Parsing user provided value of '{}'", s);
            return Long.parseLong(s);
        } catch (NumberFormatException e) {
            logger.debug("Using default value of '{}'", defaultValue);
            return defaultValue;
        }
    }

    @SuppressWarnings("unused")
    public List<RunDetailsItem> getRunDetailsItems() {
        List<RunDetailsItem> runDetailsItems = new ArrayList<>();
        ChangesRunDetailsItem.get(run).ifPresent(runDetailsItems::add);
        TestResultRunDetailsItem.get(run).ifPresent(runDetailsItems::add);
        ArtifactRunDetailsItem.get(run).ifPresent(runDetailsItems::add);
        return runDetailsItems;
    }

    public boolean isShowGraphOnBuildPage() {
        return PipelineGraphViewConfiguration.get().isShowGraphOnBuildPage();
    }

    public boolean isBuildable() {
        return run.getParent().isBuildable();
    }

    public boolean isBuildInProgress() {
        return run.isBuilding();
    }

    public Permission getPermission() {
        return Item.BUILD;
    }

    public Permission getCancelPermission() {
        return Item.CANCEL;
    }

    public Permission getConfigurePermission() {
        return Item.CONFIGURE;
    }

    public WorkflowRun getRun() {
        return run;
    }

    public String getBuildDisplayName() {
        return run.getDisplayName();
    }

    public String getBuildFullDisplayName() {
        return run.getFullDisplayName();
    }

    public boolean isRebuildAvailable() {
        Plugin rebuildPlugin = Jenkins.get().getPlugin("rebuild");
        if (rebuildPlugin != null && rebuildPlugin.getWrapper().isEnabled()) {
            // limit rebuild to parameterized jobs otherwise it duplicates rerun's behaviour
            return run.getParent().getProperty(ParametersDefinitionProperty.class) != null;
        }
        return false;
    }

    public boolean isRestartFromStageAvailable() {
        RestartDeclarativePipelineAction action = run.getAction(RestartDeclarativePipelineAction.class);
        if (action != null) {
            return action.isRestartEnabled();
        }
        return false;
    }

    /**
     * Handles the rerun request using ReplayAction feature
     */
    @RequirePOST
    @WebMethod(name = "rerun")
    @JavaScriptMethod
    public HttpResponse doRerun() {
        run.checkPermission(Item.BUILD);

        if (!run.getParent().isBuildable()) {
            return HttpResponses.errorJSON(Messages.scheduled_failure());
        }
        if (hasPasswordParameter()) {
            JSONObject obj = new JSONObject();
            obj.put("redirectUrl", getParameterizedBuildUrl());
            return HttpResponses.okJSON(obj);
        }
        ReplayAction replayAction = run.getAction(ReplayAction.class);
        if (replayAction == null) {
            return HttpResponses.errorJSON(Messages.scheduled_failure());
        }
        Queue.Item item;
        try {
            item = replayAction.run2(replayAction.getOriginalScript(), replayAction.getOriginalLoadedScripts());
        } catch (Failure e) {
            return HttpResponses.errorJSON(e.getMessage());
        }

        if (item == null) {
            return HttpResponses.errorJSON(Messages.scheduled_failure());
        }

        JSONObject obj = new JSONObject();
        obj.put("message", Messages.scheduled_success());
        obj.put("queueId", item.getId());
        return HttpResponses.okJSON(obj);
    }

    private boolean hasPasswordParameter() {
        ParametersAction parameters = run.getAction(ParametersAction.class);
        return parameters != null
                && parameters.getParameters().stream().anyMatch(PasswordParameterValue.class::isInstance);
    }

    private String getParameterizedBuildUrl() {
        if (isRebuildAvailable()) {
            return run.getUrl() + "rebuild/parameterized";
        }
        return run.getParent().getUrl() + "build?delay=0sec";
    }

    @SuppressWarnings("unused")
    @GET
    @WebMethod(name = "nextBuild")
    public HttpResponse hasNextBuild(StaplerRequest2 req) {
        run.checkPermission(Item.READ);
        String queueId = req.getParameter("queueId");
        if (queueId == null || queueId.isBlank()) {
            return HttpResponses.errorJSON("No queueId provided");
        }
        long id;
        try {
            id = Long.parseLong(queueId);
        } catch (NumberFormatException e) {
            return HttpResponses.errorJSON("queueId must be a number");
        }
        logger.debug("Searching for build with queueId: {}", id);
        WorkflowRun nextRun = findBuildByQueueId(id);
        if (nextRun == null) {
            return HttpResponses.okJSON();
        }

        JSONObject obj = new JSONObject();
        obj.put("nextBuildUrl", nextRun.getUrl() + URL_NAME + "/");
        return HttpResponses.okJSON(obj);
    }

    private @CheckForNull WorkflowRun findBuildByQueueId(long queueId) {
        for (WorkflowRun build : run.getParent().getBuilds()) {
            if (build.getNumber() <= this.run.getNumber()) {
                break;
            }
            if (build.getQueueId() == queueId) {
                return build;
            }
        }
        return null;
    }

    /**
     * Handles the cancel request.
     */
    @RequirePOST
    @JavaScriptMethod
    public HttpResponse doCancel() {
        run.checkPermission(getCancelPermission());
        if (run.isBuilding()) {
            run.doStop();
            return HttpResponses.okJSON();
        }
        String message =
                Result.ABORTED.equals(run.getResult()) ? Messages.run_alreadyCancelled() : Messages.run_isFinished();
        return HttpResponses.errorJSON(message);
    }

    /**
     * Handles the pause request.
     */
    @RequirePOST
    @JavaScriptMethod
    public HttpResponse doPause() {
        run.checkPermission(getCancelPermission());

        if (!run.isBuilding()) {
            return HttpResponses.errorJSON(Messages.run_isFinished());
        }

        FlowExecution execution = run.getExecution();
        if (execution == null) {
            return HttpResponses.errorJSON("No execution found");
        }

        // Pause is specific to CpsFlowExecution
        if (execution instanceof CpsFlowExecution) {
            CpsFlowExecution cpsExecution = (CpsFlowExecution) execution;

            try {
                cpsExecution.pause(true);
                return HttpResponses.okJSON();
            } catch (IOException e) {
                String pauseFailedMessage = Messages.run_pauseFailed();
                logger.error(pauseFailedMessage, e);
                return HttpResponses.errorJSON(pauseFailedMessage + ": " + e.getMessage());
            }
        }

        return HttpResponses.errorJSON(Messages.run_noPauseSupport());
    }

    /**
     * Handles the resume request.
     */
    @RequirePOST
    @JavaScriptMethod
    public HttpResponse doResume() {
        run.checkPermission(getCancelPermission());

        if (!run.isBuilding()) {
            return HttpResponses.errorJSON(Messages.run_isFinished());
        }

        FlowExecution execution = run.getExecution();
        if (execution == null) {
            return HttpResponses.errorJSON("No execution found");
        }

        // Resume is specific to CpsFlowExecution
        if (execution instanceof CpsFlowExecution) {
            CpsFlowExecution cpsExecution = (CpsFlowExecution) execution;

            try {
                cpsExecution.pause(false);
                return HttpResponses.okJSON();
            } catch (IOException e) {
                String resumeFailedMessage = Messages.run_resumeFailed();
                logger.error(resumeFailedMessage, e);
                return HttpResponses.errorJSON(resumeFailedMessage + ": " + e.getMessage());
            }
        }

        return HttpResponses.errorJSON(Messages.run_noPauseSupport());
    }

    /**
     * Returns the current pause state of the pipeline.
     */
    @GET
    @WebMethod(name = "pauseState")
    public HttpResponse getPauseState(StaplerRequest2 req, StaplerResponse2 rsp) {
        run.checkPermission(Item.READ);

        boolean building = run.isBuilding();
        JSONObject obj = new JSONObject();
        // A finished run reloaded from disk has no CPS program, and isPaused() logs a stack trace for it
        obj.put("paused", building && run.getExecution() instanceof CpsFlowExecution cps && cps.isPaused());
        obj.put("building", building);

        return HttpResponses.okJSON(obj);
    }

    public String getFullProjectDisplayName() {
        return run.getParent().getFullDisplayName();
    }

    private String getBuildNumber(WorkflowRun run) {
        if (run != null) {
            return String.valueOf(run.getNumber());
        }
        return null;
    }

    public String getBuildUrl() {
        return run.getParent().getUrl() + run.getNumber() + "/";
    }

    public String getPreviousBuildNumber() {
        return getBuildNumber(run.getPreviousBuild());
    }

    /**
     * The run whose stages are shown as placeholders for the stages this run has not reached yet.
     * A previous run that is still in progress has not reached its later stages either.
     */
    public String getPreviousBuildUrl() {
        WorkflowRun previousBuild = run.getPreviousCompletedBuild();
        if (previousBuild == null) {
            return null;
        }
        return run.getParent().getUrl() + previousBuild.getNumber() + "/";
    }

    public String getNextBuildNumber() {
        return getBuildNumber(run.getNextBuild());
    }

    public String getNormalizedParentJobPath() {
        boolean isMultiBranch =
                run.getParent().getProperty("org.jenkinsci.plugins.workflow.multibranch.BranchJobProperty") != null;
        return isMultiBranch
                ? run.getParent().getParent().getUrl()
                : run.getParent().getUrl();
    }

    /** Appended to the graph endpoint URLs, so immutable responses change with the graph cache. */
    public int getGraphCacheVersion() {
        return PipelineGraphViewCache.SCHEMA_VERSION;
    }

    public String getCurrentRunStartTime() {
        return String.valueOf(run.getStartTimeInMillis());
    }

    public String getPreviousRunStartTime() {
        WorkflowRun previousBuild = run.getPreviousCompletedBuild();
        if (previousBuild == null) {
            return null;
        }
        return String.valueOf(previousBuild.getStartTimeInMillis());
    }

    @GET
    @WebMethod(name = "tree")
    public void getTree(StaplerRequest2 req, StaplerResponse2 rsp) throws IOException, ServletException {
        run.checkPermission(Item.READ);
        rsp.setStatus(200);
        rsp.setContentType("application/json;charset=UTF-8");
        setCache(rsp, true);
        if (PipelineGraphViewCache.get().tryServeTree(run, rsp.getOutputStream())) {
            return;
        }
        PipelineGraph tree = graphApi.createTree();
        setCache(rsp, tree.complete);
        PipelineJsonWriter.writeWithInputPermissions(tree, run, rsp.getOutputStream());
    }

    // Icon related methods these may appear as unused but are used by /lib/hudson/buildCaption.jelly
    @SuppressWarnings("unused")
    public String getUrl() {
        return run.getUrl();
    }

    @SuppressWarnings("unused")
    public BallColor getIconColor() {
        return run.getIconColor();
    }

    @Override
    public String getIconFileName() {
        return "symbol-git-network-outline plugin-ionicons-api";
    }
}
