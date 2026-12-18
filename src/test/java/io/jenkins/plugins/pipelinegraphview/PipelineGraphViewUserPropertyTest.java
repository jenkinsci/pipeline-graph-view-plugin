package io.jenkins.plugins.pipelinegraphview;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import hudson.model.User;
import hudson.security.ACL;
import hudson.security.ACLContext;
import io.jenkins.plugins.pipelinegraphview.multipipelinegraphview.MultiPipelineGraphViewAction;
import java.util.Map;
import jenkins.model.Jenkins;
import jenkins.model.experimentalflags.UserExperimentalFlagsProperty;
import org.htmlunit.html.DomElement;
import org.htmlunit.html.HtmlCheckBoxInput;
import org.htmlunit.html.HtmlForm;
import org.htmlunit.html.HtmlPage;
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.jvnet.hudson.test.JenkinsRule;
import org.jvnet.hudson.test.junit.jupiter.WithJenkins;

@WithJenkins
class PipelineGraphViewUserPropertyTest {

    private JenkinsRule j;

    @BeforeEach
    void setUp(JenkinsRule j) {
        this.j = j;
        j.jenkins.setSecurityRealm(j.createDummySecurityRealm());
    }

    @Test
    void appearancePageRoundTrip() throws Exception {
        PipelineGraphViewConfiguration.get().setShowStageNames(true);
        User alice = User.getById("alice", true);
        assertNull(alice.getProperty(PipelineGraphViewUserProperty.class));

        try (JenkinsRule.WebClient wc = j.createWebClient().login("alice")) {
            HtmlPage page = wc.goTo(alice.getUrl() + "/appearance");
            HtmlForm form = page.getFormByName("config");
            HtmlCheckBoxInput names = form.getInputByName("_.showStageNames");
            HtmlCheckBoxInput durations = form.getInputByName("_.showStageDurations");
            HtmlCheckBoxInput topLevel = form.getInputByName("_.topLevelStagesOnly");
            // Before the user saves anything, the global defaults are shown
            assertTrue(names.isChecked());
            assertFalse(durations.isChecked());
            assertFalse(topLevel.isChecked());

            names.setChecked(false);
            durations.setChecked(true);
            topLevel.setChecked(true);
            j.submit(form);
        }

        PipelineGraphViewUserProperty property = alice.getProperty(PipelineGraphViewUserProperty.class);
        assertNotNull(property);
        assertFalse(property.isShowStageNames());
        assertTrue(property.isShowStageDurations());
        assertTrue(property.isTopLevelStagesOnly());

        try (JenkinsRule.WebClient wc = j.createWebClient().login("alice")) {
            HtmlForm form = wc.goTo(alice.getUrl() + "/appearance").getFormByName("config");
            assertFalse(((HtmlCheckBoxInput) form.getInputByName("_.showStageNames")).isChecked());
            assertTrue(((HtmlCheckBoxInput) form.getInputByName("_.showStageDurations")).isChecked());
        }
    }

    @Test
    void userPreferencesOverrideGlobalDefaults() throws Exception {
        PipelineGraphViewConfiguration config = PipelineGraphViewConfiguration.get();
        config.setShowStageNames(true);
        config.setShowStageDurations(false);
        config.setTopLevelStagesOnly(true);

        User alice = User.getById("alice", true);
        PipelineGraphViewUserProperty property = new PipelineGraphViewUserProperty();
        property.setShowStageNames(false);
        property.setShowStageDurations(true);
        property.setTopLevelStagesOnly(false);
        alice.addProperty(property);
        User.getById("bob", true);

        MultiPipelineGraphViewAction action = new MultiPipelineGraphViewAction(j.createProject(WorkflowJob.class));

        try (ACLContext ignored = ACL.as(alice)) {
            assertFalse(action.isShowStageNames());
            assertTrue(action.isShowStageDurations());
            assertFalse(action.isTopLevelStagesOnly());
        }
        try (ACLContext ignored = ACL.as(User.getById("bob", false))) {
            assertTrue(action.isShowStageNames());
            assertFalse(action.isShowStageDurations());
            assertTrue(action.isTopLevelStagesOnly());
        }
        try (ACLContext ignored = ACL.as2(Jenkins.ANONYMOUS2)) {
            assertTrue(action.isShowStageNames());
            assertFalse(action.isShowStageDurations());
            assertTrue(action.isTopLevelStagesOnly());
        }
    }

    @Test
    void everyGraphViewRendersTheUserDefaults() throws Exception {
        PipelineGraphViewConfiguration config = PipelineGraphViewConfiguration.get();
        config.setShowStageNames(true);
        config.setShowStageDurations(false);
        config.setShowGraphOnBuildPage(true);
        config.setShowGraphOnJobPage(true);
        config.setTopLevelStagesOnly(true);

        User alice = User.getById("alice", true);
        PipelineGraphViewUserProperty property = new PipelineGraphViewUserProperty();
        property.setShowStageNames(false);
        property.setShowStageDurations(true);
        property.setTopLevelStagesOnly(false);
        alice.addProperty(property);

        WorkflowJob job = j.createProject(WorkflowJob.class, "job");
        job.setDefinition(new CpsFlowDefinition("stage('one') { echo 'hi' }", true));
        WorkflowRun run = j.buildAndAssertSuccess(job);

        String[] pages = {run.getUrl(), run.getUrl() + "stages/", job.getUrl(), job.getUrl() + "multi-pipeline-graph/"};
        try (JenkinsRule.WebClient wc = j.createWebClient().login("alice")) {
            for (String page : pages) {
                HtmlPage html = wc.goTo(page);
                assertPreferences(html, page, "false", "true");
                assertTopLevelStagesOnly(html, page, "false");
            }
        }
        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            for (String page : pages) {
                HtmlPage html = wc.goTo(page);
                assertPreferences(html, page, "true", "false");
                assertTopLevelStagesOnly(html, page, "true");
            }
        }
    }

    @Test
    void buildHistorySnippetsRenderTheUserDefaults() throws Exception {
        PipelineGraphViewConfiguration config = PipelineGraphViewConfiguration.get();
        config.setShowStageNames(true);
        config.setShowStageDurations(false);

        User alice = User.getById("alice", true);
        // Build history entries only show stage snippets on the new job page
        alice.addProperty(new UserExperimentalFlagsProperty(Map.of("new-job-page.flag", "true")));
        PipelineGraphViewUserProperty property = new PipelineGraphViewUserProperty();
        property.setShowStageNames(false);
        property.setShowStageDurations(true);
        alice.addProperty(property);
        User.getById("bob", true).addProperty(new UserExperimentalFlagsProperty(Map.of("new-job-page.flag", "true")));

        WorkflowJob job = j.createProject(WorkflowJob.class, "job");
        job.setDefinition(new CpsFlowDefinition("stage('one') { echo 'hi' }", true));
        j.buildAndAssertSuccess(job);

        // The build history list fetches its entries, and so the stage snippets, from this URL
        String history = job.getUrl() + "buildHistory/ajax";
        try (JenkinsRule.WebClient wc = j.createWebClient().login("alice")) {
            HtmlPage page = (HtmlPage) wc.goTo(history, null);
            assertNotNull(page.querySelector("[data-type='pipeline-graph-host']"), "no build history snippet");
            assertPreferences(page, history, "false", "true");
        }
        try (JenkinsRule.WebClient wc = j.createWebClient().login("bob")) {
            assertPreferences((HtmlPage) wc.goTo(history, null), history, "true", "false");
        }
    }

    private static void assertPreferences(HtmlPage page, String url, String names, String durations) {
        DomElement template = page.querySelector("template[data-module='user-preferences']");
        assertNotNull(template, "no user-preferences template on " + url);
        assertEquals(names, template.getAttribute("data-preference-show-stage-names"), url);
        assertEquals(durations, template.getAttribute("data-preference-show-stage-durations"), url);
    }

    private static void assertTopLevelStagesOnly(HtmlPage page, String url, String topLevelStagesOnly) {
        DomElement template = page.querySelector("template[data-module='user-preferences']");
        assertNotNull(template, "no user-preferences template on " + url);
        assertEquals(topLevelStagesOnly, template.getAttribute("data-preference-top-level-stages-only"), url);
    }
}
