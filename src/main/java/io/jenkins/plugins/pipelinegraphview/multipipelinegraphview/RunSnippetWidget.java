package io.jenkins.plugins.pipelinegraphview.multipipelinegraphview;

import edu.umd.cs.findbugs.annotations.NonNull;
import hudson.Extension;
import hudson.widgets.Widget;
import java.util.Collection;
import java.util.List;
import jenkins.model.experimentalflags.UserExperimentalFlag;
import jenkins.widgets.WidgetFactory;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;

/**
 * Loads the script that shows the stages in the new job page's builds list. The builds are fetched
 * after the page has loaded, and scripts in them don't run, so the page itself has to load it.
 */
public class RunSnippetWidget extends Widget {

    @Extension
    public static class Factory extends WidgetFactory<WorkflowJob, RunSnippetWidget> {

        @Override
        public Class<WorkflowJob> type() {
            return WorkflowJob.class;
        }

        @Override
        public Class<RunSnippetWidget> widgetType() {
            return RunSnippetWidget.class;
        }

        @NonNull
        @Override
        public Collection<RunSnippetWidget> createFor(@NonNull WorkflowJob target) {
            // The classic job page doesn't show stages in its builds list
            if (!Boolean.TRUE.equals(
                    UserExperimentalFlag.getFlagValueForCurrentUser(MultiPipelineGraphViewAction.NEW_JOB_PAGE_FLAG))) {
                return List.of();
            }
            return List.of(new RunSnippetWidget());
        }
    }
}
