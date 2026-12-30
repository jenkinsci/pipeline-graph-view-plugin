package io.jenkins.plugins.pipelinegraphview.multipipelinegraphview;

import edu.umd.cs.findbugs.annotations.NonNull;
import hudson.Extension;
import hudson.model.Action;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewUserProperty;
import java.util.Collection;
import java.util.List;
import jenkins.model.Tab;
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
        StageDurationsAction action = new StageDurationsAction();
        if (!PipelineGraphViewUserProperty.pinStageHistoryForCurrentUser()) {
            return List.of(action);
        }
        return List.of(new Tab(target) {
            @Override
            public String getIconFileName() {
                return action.getIconFileName();
            }

            @Override
            public String getDisplayName() {
                return action.getDisplayName();
            }

            @Override
            public String getUrlName() {
                return action.getUrlName();
            }
        });
    }
}
