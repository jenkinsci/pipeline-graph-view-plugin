package io.jenkins.plugins.pipelinegraphview.multipipelinegraphview;

import edu.umd.cs.findbugs.annotations.NonNull;
import hudson.Extension;
import hudson.model.Action;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewUserProperty;
import java.util.Collection;
import java.util.List;
import jenkins.model.TransientActionFactory;
import jenkins.model.experimentalflags.UserExperimentalFlag;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;

/**
 * Offers Stage history in the menu or as a pinned tab on the new job page.
 */
@Extension
public class StageDurationsActionFactory extends TransientActionFactory<WorkflowJob> {

    @Override
    public Class<WorkflowJob> type() {
        return WorkflowJob.class;
    }

    @NonNull
    @Override
    public Collection<? extends Action> createFor(@NonNull WorkflowJob target) {
        // The classic job page would list it in the sidebar too
        if (!Boolean.TRUE.equals(
                UserExperimentalFlag.getFlagValueForCurrentUser(MultiPipelineGraphViewAction.NEW_JOB_PAGE_FLAG))) {
            return List.of();
        }
        if (PipelineGraphViewUserProperty.pinStageHistoryForCurrentUser()) {
            return List.of(new StageHistoryTab(target));
        }
        return List.of(new StageDurationsAction());
    }
}
