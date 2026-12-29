package io.jenkins.plugins.pipelinegraphview;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasSize;

import hudson.model.User;
import java.util.List;
import java.util.Map;
import jenkins.model.experimentalflags.UserExperimentalFlagsProperty;
import org.htmlunit.html.DomNode;
import org.htmlunit.html.HtmlPage;
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.jvnet.hudson.test.JenkinsRule;
import org.jvnet.hudson.test.junit.jupiter.WithJenkins;

/**
 * The new job and build pages put what plugins add to the classic pages in a "Legacy" card, which
 * is shown even if all they add is a script.
 */
@WithJenkins
class LegacyCardTest {

    private static final String RUN_SNIPPET_SCRIPT = "script[src$='run-snippet-bundle.js']";

    private JenkinsRule j;
    private WorkflowRun run;

    @BeforeEach
    void setUp(JenkinsRule j) throws Exception {
        this.j = j;
        j.jenkins.setSecurityRealm(j.createDummySecurityRealm());
        PipelineGraphViewConfiguration.get().setShowGraphOnBuildPage(true);
        PipelineGraphViewConfiguration.get().setShowGraphOnJobPage(true);
        WorkflowJob job = j.createProject(WorkflowJob.class, "example");
        job.setDefinition(new CpsFlowDefinition("stage('Build') { echo 'hi' }", true));
        run = j.buildAndAssertSuccess(job);
    }

    @Test
    void stageMatrixIsOptInAndIndependentOfTheGraph() throws Exception {
        String url = run.getParent().getUrl();
        String root = "#stage-durations-root[data-embedded=true]";
        assertThat(select(url, false, root), empty());
        assertThat(select(url, true, root), empty());

        PipelineGraphViewConfiguration.get().setShowStageMatrixOnJobPage(true);
        assertThat(select(url, false, root), hasSize(1));
        assertThat(select(url, false, "#multiple-pipeline-root"), hasSize(1));
        assertThat(select(url, true, root), hasSize(1));
        assertThat(select(url, true, RUN_SNIPPET_SCRIPT), hasSize(1));

        PipelineGraphViewConfiguration.get().setShowGraphOnJobPage(false);
        assertThat(select(url, false, root), hasSize(1));
        assertThat(select(url, false, "#multiple-pipeline-root"), empty());
        WorkflowJob emptyJob = j.createProject(WorkflowJob.class, "empty");
        assertThat(select(emptyJob.getUrl(), false, root), empty());
    }

    @Test
    void newBuildPageHasOnlyTheStagesCard() throws Exception {
        assertThat(select(run.getUrl(), true, "#graph"), hasSize(1));
    }

    @Test
    void classicBuildPageHasTheGraph() throws Exception {
        assertThat(select(run.getUrl(), false, "#graph"), hasSize(1));
    }

    @Test
    void newJobPageLoadsTheRunSnippetsOutsideOfACard() throws Exception {
        String url = run.getParent().getUrl();

        assertThat(select(url, true, RUN_SNIPPET_SCRIPT), hasSize(1));
        assertThat(select(url, true, ".jenkins-card " + RUN_SNIPPET_SCRIPT), empty());
        assertThat(select(url, true, "#multiple-pipeline-root"), empty());
    }

    @Test
    void classicJobPageHasTheGraphWithoutTheRunSnippets() throws Exception {
        String url = run.getParent().getUrl();

        assertThat(select(url, false, "#multiple-pipeline-root"), hasSize(1));
        assertThat(select(url, false, RUN_SNIPPET_SCRIPT), empty());
    }

    private List<DomNode> select(String url, boolean newPages, String selector) throws Exception {
        String id = newPages ? "alice" : "bob";
        String flag = String.valueOf(newPages);
        User.getById(id, true)
                .addProperty(new UserExperimentalFlagsProperty(
                        Map.of("new-build-page.flag", flag, "new-job-page.flag", flag)));
        try (JenkinsRule.WebClient wc = j.createWebClient().login(id)) {
            wc.getOptions().setJavaScriptEnabled(false);
            HtmlPage page = wc.goTo(url);
            return List.copyOf(page.querySelectorAll(selector));
        }
    }
}
