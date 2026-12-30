package io.jenkins.plugins.pipelinegraphview.multipipelinegraphview;

import hudson.Util;
import hudson.model.Action;
import hudson.model.Item;
import hudson.security.Permission;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewConfiguration;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewUserProperty;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineGraphViewCache;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineJsonWriter;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineState;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.Iterator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import jenkins.model.experimentalflags.UserExperimentalFlag;
import jenkins.widgets.HistoryPageFilter;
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

    // Bounds how many builds one request loads when few of them match
    static int maxScanned = 2 * MAX_RUNS;

    private static final Set<PipelineState> BUILD_STATUSES = EnumSet.of(
            PipelineState.RUNNING,
            PipelineState.SUCCESS,
            PipelineState.UNSTABLE,
            PipelineState.FAILURE,
            PipelineState.ABORTED,
            PipelineState.NOT_BUILT);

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
        String start = req.getParameter("start");
        String search = Util.fixEmpty(req.getParameter("search"));
        Set<PipelineState> statuses;
        Iterator<WorkflowRun> selected = null;
        WorkflowRun run;
        try {
            int ceiling = start == null ? Integer.MAX_VALUE : positiveNumber(start);
            Set<Integer> numbers = comparisonNumbers(search);
            if (numbers.isEmpty()) {
                run = start == null ? target.getLastBuild() : target.getNearestOldBuild(ceiling);
            } else {
                // Sparse comparisons should not load every build between the requested numbers.
                selected = numbers.stream()
                        .filter(number -> number <= ceiling)
                        .map(target::getBuildByNumber)
                        .filter(Objects::nonNull)
                        .iterator();
                run = selected.hasNext() ? selected.next() : null;
                search = null;
            }
            statuses = statuses(req.getParameter("status"));
        } catch (IllegalArgumentException e) {
            rsp.sendError(HttpServletResponse.SC_BAD_REQUEST);
            return;
        }

        List<PipelineRun> pipelineRuns = new ArrayList<>();
        EtagBuilder etagBuilder = new EtagBuilder();
        for (int scanned = 0; run != null && scanned < maxScanned && pipelineRuns.size() < limit; scanned++) {
            if (matches(run, search, statuses)) {
                PipelineRun r = new PipelineRun(run);
                etagBuilder.add(r);
                pipelineRuns.add(r);
            }
            run = selected == null ? run.getPreviousBuild() : (selected.hasNext() ? selected.next() : null);
        }

        boolean truncated = run != null && pipelineRuns.size() < limit;
        if (truncated) {
            rsp.setHeader("X-Next-Build", Integer.toString(run.getNumber()));
        }
        // The ETag only covers the builds returned, not where to continue from
        String etag = truncated ? null : etagBuilder.getEtag();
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

    /** Only a complete list such as "#12, #5" opts into exact comparison. */
    private static Set<Integer> comparisonNumbers(String search) {
        if (search == null || !search.contains(",")) {
            return Set.of();
        }
        String[] parts = search.split(",", MAX_RUNS + 1);
        if (parts.length > MAX_RUNS) {
            return Set.of();
        }
        Set<Integer> numbers = new TreeSet<>(Comparator.reverseOrder());
        for (String part : parts) {
            String token = part.trim();
            if (!token.matches("#[1-9][0-9]{0,9}")) {
                return Set.of();
            }
            try {
                numbers.add(Integer.valueOf(token.substring(1)));
            } catch (NumberFormatException ex) {
                return Set.of();
            }
        }
        return numbers;
    }

    private static int positiveNumber(String value) {
        int number = Integer.parseInt(value);
        if (number <= 0) throw new IllegalArgumentException();
        return number;
    }

    private static Set<PipelineState> statuses(String parameter) {
        Set<PipelineState> statuses = EnumSet.noneOf(PipelineState.class);
        if (Util.fixEmpty(parameter) != null) {
            for (String value : parameter.split(",")) {
                PipelineState status = PipelineState.fromWire(value);
                if (!BUILD_STATUSES.contains(status)) {
                    throw new IllegalArgumentException(value);
                }
                statuses.add(status);
            }
        }
        return statuses;
    }

    /** Matches builds the way the search and status filter of the job page's builds list do. */
    private static boolean matches(WorkflowRun run, String search, Set<PipelineState> statuses) {
        PipelineState status = run.isBuilding() ? PipelineState.RUNNING : PipelineState.of(run);
        if (!statuses.isEmpty() && !statuses.contains(status)) {
            return false;
        }
        if (search == null) {
            return true;
        }
        HistoryPageFilter<WorkflowRun> filter = new HistoryPageFilter<>(1);
        filter.setSearchString(search);
        filter.add(List.of(run));
        return filter.size() > 0;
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
