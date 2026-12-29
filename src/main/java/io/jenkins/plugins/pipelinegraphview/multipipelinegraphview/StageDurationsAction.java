package io.jenkins.plugins.pipelinegraphview.multipipelinegraphview;

import io.jenkins.plugins.pipelinegraphview.Messages;
import jenkins.model.Tab;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;

/**
 * Opens a table of how long each stage took in recent builds from the job tab bar.
 * The page itself is served by {@link MultiPipelineGraphViewAction}.
 */
public class StageDurationsAction extends Tab {

    public StageDurationsAction(WorkflowJob job) {
        super(job);
    }

    @Override
    public String getIconFileName() {
        return "symbol-stopwatch-outline plugin-ionicons-api";
    }

    @Override
    public String getDisplayName() {
        return Messages.stageDurations();
    }

    @Override
    public String getUrlName() {
        return "multi-pipeline-graph/durations";
    }
}
