package io.jenkins.plugins.pipelinegraphview.multipipelinegraphview;

import hudson.model.Action;
import hudson.model.Item;
import hudson.security.Permission;
import hudson.util.RunList;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewConfiguration;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewUserProperty;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineGraphViewCache;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineJsonWriter;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import jenkins.model.experimentalflags.UserExperimentalFlag;
import org.jenkins.ui.icon.IconSpec;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.kohsuke.accmod.Restricted;
import org.kohsuke.accmod.restrictions.NoExternalUse;
import org.kohsuke.stapler.StaplerRequest2;
import org.kohsuke.stapler.StaplerResponse2;
import org.kohsuke.stapler.WebMethod;
import org.kohsuke.stapler.verb.GET;

public class MultiPipelineGraphViewAction implements Action, IconSpec {
    private static final int DEFAULT_RUNS = 10;

    // Enough history to tell when a stage's duration changed, without loading every build
    static final int MAX_RUNS = 50;

    static final String NEW_JOB_PAGE_FLAG = "jenkins.model.experimentalflags.NewJobPageUserExperimentalFlag";

    private final WorkflowJob target;

    public MultiPipelineGraphViewAction(WorkflowJob target) {
        this.target = target;
    }

    public String getJobDisplayName() {
        return target.getDisplayName();
    }

    public boolean isBuildable() {
        return target.isBuildable();
    }

    public boolean isParameterized() {
        return target.isParameterized();
    }

    public Permission getPermission() {
        return Item.BUILD;
    }

    public Permission getConfigurePermission() {
        return Item.CONFIGURE;
    }

    @SuppressWarnings("unused")
    public boolean isShowStageMatrixOnJobPage() {
        return PipelineGraphViewConfiguration.get().isShowStageMatrixOnJobPage();
    }

    @SuppressWarnings("unused")
    public boolean isShowGraphOnJobPage() {
        return PipelineGraphViewConfiguration.get().isShowGraphOnJobPage();
    }

    @SuppressWarnings("unused")
    public boolean isShowStageNames() {
        return PipelineGraphViewUserProperty.showStageNamesForCurrentUser();
    }

    @SuppressWarnings("unused")
    public boolean isShowStageDurations() {
        return PipelineGraphViewUserProperty.showStageDurationsForCurrentUser();
    }

    @SuppressWarnings("unused")
    public boolean isTopLevelStagesOnly() {
        return PipelineGraphViewUserProperty.topLevelStagesOnlyForCurrentUser();
    }

    @GET
    @WebMethod(name = "runs")
    public void getRuns(StaplerRequest2 req, StaplerResponse2 rsp) throws ServletException, IOException {
        target.checkPermission(Item.READ);
        int limit = runsLimit(req.getParameter("limit"));
        RunList<WorkflowRun> runs = target.getBuilds();
        List<PipelineRun> pipelineRuns = new ArrayList<>();

        EtagBuilder etagBuilder = new EtagBuilder();
        for (WorkflowRun run : runs) {
            PipelineRun r = new PipelineRun(run);
            etagBuilder.add(r);
            pipelineRuns.add(r);
            if (pipelineRuns.size() >= limit) {
                break;
            }
        }

        String etag = etagBuilder.getEtag();
        String header = req.getHeader("If-None-Match");
        if (etag != null && etag.equals(header)) {
            rsp.setStatus(HttpServletResponse.SC_NOT_MODIFIED);
            return;
        }

        if (etag != null) {
            rsp.setHeader("ETag", etag);
        }
        rsp.setHeader("Cache-Control", "no-cache");
        rsp.setStatus(200);
        rsp.setContentType("application/json;charset=UTF-8");
        PipelineJsonWriter.write(pipelineRuns, rsp.getOutputStream());
    }

    static int runsLimit(String parameter) {
        if (parameter == null) {
            return DEFAULT_RUNS;
        }
        try {
            return (int) Math.max(1, Math.min(MAX_RUNS, Long.parseLong(parameter)));
        } catch (NumberFormatException e) {
            return DEFAULT_RUNS;
        }
    }

    public String getJobUrl() {
        return target.getUrl();
    }

    /**
     * The job, which the new job page's layout renders the header and controls for.
     */
    @Restricted(NoExternalUse.class)
    public WorkflowJob getObject() {
        return target;
    }

    public String getNormalizedParentJobPath() {
        boolean isMultiBranch =
                target.getProperty("org.jenkinsci.plugins.workflow.multibranch.BranchJobProperty") != null;
        return isMultiBranch ? target.getParent().getUrl() : target.getUrl();
    }

    /** Appended to the graph endpoint URLs, so immutable responses change with the graph cache. */
    public int getGraphCacheVersion() {
        return PipelineGraphViewCache.SCHEMA_VERSION;
    }

    @Override
    public String getIconFileName() {
        return null;
    }

    @Override
    public String getDisplayName() {
        return "Stages";
    }

    @Override
    public String getUrlName() {
        return "multi-pipeline-graph";
    }

    @Override
    public String getIconClassName() {
        if (Boolean.TRUE.equals(UserExperimentalFlag.getFlagValueForCurrentUser(NEW_JOB_PAGE_FLAG))) {
            return null;
        }
        return "symbol-layers-outline plugin-ionicons-api";
    }
}
