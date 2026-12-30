package io.jenkins.plugins.pipelinegraphview.multipipelinegraphview;

import jenkins.model.Tab;
import org.jenkins.ui.icon.IconSpec;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;

/**
 * Stage history for users who pinned it to the new job page's tab bar.
 */
public class StageHistoryTab extends Tab implements IconSpec {

    private final StageDurationsAction action = new StageDurationsAction();

    public StageHistoryTab(WorkflowJob job) {
        super(job);
    }

    @Override
    public String getIconFileName() {
        return action.getIconFileName();
    }

    @Override
    public String getIconClassName() {
        return action.getIconClassName();
    }

    @Override
    public String getDisplayName() {
        return action.getDisplayName();
    }

    @Override
    public String getUrlName() {
        return action.getUrlName();
    }
}
