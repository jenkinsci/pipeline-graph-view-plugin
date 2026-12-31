package io.jenkins.plugins.pipelinegraphview.multipipelinegraphview;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import hudson.model.Result;
import hudson.model.User;
import hudson.security.ACL;
import hudson.security.ACLContext;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewUserProperty;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineGraphViewCache;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import jenkins.model.experimentalflags.UserExperimentalFlagsProperty;
import net.sf.json.JSONArray;
import net.sf.json.JSONObject;
import org.htmlunit.WebResponse;
import org.htmlunit.html.HtmlPage;
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.jenkinsci.plugins.workflow.test.steps.SemaphoreStep;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.jvnet.hudson.test.JenkinsRule;
import org.jvnet.hudson.test.junit.jupiter.WithJenkins;

@WithJenkins
class StageDurationsActionTest {

    private static final String DURATIONS_TAB = "a[href$='/multi-pipeline-graph/durations']";

    private JenkinsRule j;
    private WorkflowJob job;

    @BeforeEach
    void setUp(JenkinsRule j) throws Exception {
        this.j = j;
        j.jenkins.setSecurityRealm(j.createDummySecurityRealm());
        job = j.createProject(WorkflowJob.class, "example");
        job.setDefinition(new CpsFlowDefinition("stage('Build') { echo 'hi' }", true));
    }

    private static void pinHistory(User user) throws Exception {
        var preferences = new PipelineGraphViewUserProperty();
        preferences.setPinStageHistory(true);
        user.addProperty(preferences);
    }

    @Test
    void defaultsToTheMenuForOtherUsers() throws Exception {
        pinHistory(userWithNewJobPage("alice", true));
        try (ACLContext ignored = ACL.as(userWithNewJobPage("bob", true))) {
            assertThat(job.getAction(StageDurationsAction.class), notNullValue());
        }
    }

    @Test
    void pinnedUsersGetATabInsteadOfTheMenuItem() throws Exception {
        User alice = userWithNewJobPage("alice", true);
        pinHistory(alice);
        try (ACLContext ignored = ACL.as(alice)) {
            assertThat(job.getAction(StageHistoryTab.class), notNullValue());
            assertThat(job.getAction(StageDurationsAction.class), nullValue());
        }
    }

    @Test
    void linksToStageDurationsFromTheNewJobPage() throws Exception {
        pinHistory(userWithNewJobPage("alice", true));

        try (JenkinsRule.WebClient wc = j.createWebClient().login("alice")) {
            wc.getOptions().setJavaScriptEnabled(false);
            HtmlPage page = wc.goTo(job.getUrl());
            var link = page.querySelector(DURATIONS_TAB);
            assertThat(link, notNullValue());
            assertThat(link.getTextContent(), containsString("Stage history"));
        }
    }

    @Test
    void notOfferedOnTheClassicJobPage() throws Exception {
        User bob = userWithNewJobPage("bob", false);
        pinHistory(bob);

        try (ACLContext ignored = ACL.as(bob)) {
            assertThat(new StageDurationsActionFactory().createFor(job), empty());
        }
    }

    @Test
    void durationsPageShowsANoticeWithoutBuilds() throws Exception {
        pinHistory(userWithNewJobPage("alice", true));

        try (JenkinsRule.WebClient wc = j.createWebClient().login("alice")) {
            HtmlPage page = wc.getPage(job, "multi-pipeline-graph/durations");
            assertThat(page.getElementById("stage-durations-root"), nullValue());
            assertThat(page.querySelector(".jenkins-notice").getTextContent(), containsString("No builds"));
        }
    }

    @Test
    void durationsPageRenders() throws Exception {
        pinHistory(userWithNewJobPage("alice", true));
        j.buildAndAssertSuccess(job);

        try (JenkinsRule.WebClient wc = j.createWebClient().login("alice")) {
            wc.getOptions().setThrowExceptionOnScriptError(false);
            HtmlPage page = wc.getPage(job, "multi-pipeline-graph/durations");
            assertThat(page.getElementById("stage-durations-root"), notNullValue());
            assertThat(
                    page.getElementById("stage-durations-root").getAttribute("data-current-job-path"),
                    is(j.contextPath + "/job/example/"));
            assertThat(
                    "the durations page's graph requests carry the cache token",
                    page.getElementById("stage-durations-root").getAttribute("data-graph-cache-version"),
                    is(String.valueOf(PipelineGraphViewCache.SCHEMA_VERSION)));
        }
    }

    private static User userWithNewJobPage(String id, boolean enabled) throws Exception {
        User user = User.getById(id, true);
        user.addProperty(new UserExperimentalFlagsProperty(Map.of("new-job-page.flag", String.valueOf(enabled))));
        return user;
    }

    @Test
    void runsLimitDefaultsAndIsCapped() {
        assertThat(MultiPipelineGraphViewAction.runsLimit(null), is(10));
        assertThat(MultiPipelineGraphViewAction.runsLimit("25"), is(25));
        assertThat(MultiPipelineGraphViewAction.runsLimit("500"), is(MultiPipelineGraphViewAction.MAX_RUNS));
        assertThat(MultiPipelineGraphViewAction.runsLimit("0"), is(1));
        assertThat(MultiPipelineGraphViewAction.runsLimit("lots"), is(10));
    }

    @Test
    void filtersRunsByStatusBeforeLimitingThem() throws Exception {
        j.buildAndAssertSuccess(job);
        job.setDefinition(new CpsFlowDefinition("error 'sample'", true));
        j.buildAndAssertStatus(Result.FAILURE, job);
        job.setDefinition(new CpsFlowDefinition("unstable 'sample'", true));
        j.buildAndAssertStatus(Result.UNSTABLE, job);

        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            assertThat(ids(wc, "limit=1&status=success"), contains("1"));
            assertThat(ids(wc, "status=success,failure"), contains("2", "1"));
            assertThat(ids(wc, "status="), contains("3", "2", "1"));
            assertThat(ids(wc, "status=running"), empty());
            wc.assertFails(RUNS + "status=success,invalid", 400);
            wc.assertFails(RUNS + "status=skipped", 400);
        }
    }

    @Test
    void aBuildThatIsAlreadyUnstableIsInProgressUntilItEnds() throws Exception {
        job.setDefinition(new CpsFlowDefinition("unstable 'sample'\nsemaphore 'wait'", true));
        WorkflowRun run = job.scheduleBuild2(0).waitForStart();
        SemaphoreStep.waitForStart("wait/1", run);

        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            assertThat(ids(wc, "status=running"), contains("1"));
            assertThat(ids(wc, "status=unstable"), empty());

            SemaphoreStep.success("wait/1", null);
            j.waitForCompletion(run);
            assertThat(ids(wc, "status=running"), empty());
            assertThat(ids(wc, "status=unstable"), contains("1"));
        }
    }

    @Test
    void searchesRunsLikeTheBuildsList() throws Exception {
        for (int i = 0; i < 12; i++) {
            j.buildAndAssertSuccess(job);
        }
        job.getBuildByNumber(3).setDescription("Release candidate");
        job.getBuildByNumber(5).setDisplayName("v1.0");

        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            assertThat(ids(wc, "search=%232"), contains("2"));
            assertThat(ids(wc, "search=5"), contains("5"));
            assertThat(ids(wc, "search=%231"), contains("12", "11", "10", "1"));
            assertThat(ids(wc, "search=candidate"), contains("3"));
            assertThat(ids(wc, "search=v1.0&status=success"), contains("5"));
            assertThat(ids(wc, "search=v1.0&status=failure"), empty());
        }
    }

    @Test
    void comparesExactBuildsWithoutScanningIntermediateRuns() throws Exception {
        for (int i = 0; i < 12; i++) {
            j.buildAndAssertSuccess(job);
        }
        int previous = MultiPipelineGraphViewAction.maxScanned;
        MultiPipelineGraphViewAction.maxScanned = 2;
        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            WebResponse response = runs(wc, "compare=12,1");
            assertThat(ids(response), contains("12", "1"));
            assertThat(response.getResponseHeaderValue("X-Next-Build"), nullValue());
            assertThat(ids(wc, "compare=1,12,1&start=11"), contains("1"));
            assertThat(ids(wc, "compare=99,5&status=success"), contains("5"));
            assertThat(ids(wc, "compare=12,5&status=failure"), empty());
            assertThat(ids(wc, "compare=12,5&limit=1"), contains("12"));
            assertThat(ids(wc, "compare=" + "1,".repeat(50) + "12"), contains("12", "1"));
        } finally {
            MultiPipelineGraphViewAction.maxScanned = previous;
        }
    }

    @Test
    void rejectsInvalidComparisons() throws Exception {
        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            for (String invalid : List.of("", "1,", "1,0", "2,a", "1000000000", "1&search=test")) {
                wc.assertFails(RUNS + "compare=" + invalid, 400);
            }
            String tooMany = java.util.stream.IntStream.rangeClosed(1, 51)
                    .mapToObj(Integer::toString)
                    .collect(java.util.stream.Collectors.joining(","));
            wc.assertFails(RUNS + "compare=" + tooMany, 400);
        }
    }

    @Test
    void startsFromTheNearestOlderBuild() throws Exception {
        for (int i = 0; i < 4; i++) {
            j.buildAndAssertSuccess(job);
        }
        job.getBuildByNumber(3).delete();

        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            assertThat(ids(wc, "start=3"), contains("2", "1"));
            wc.assertFails(RUNS + "start=-1", 400);
            wc.assertFails(RUNS + "start=9999999999", 400);
        }
    }

    @Test
    void saysWhereToContinueWhenFewBuildsMatch() throws Exception {
        job.setDefinition(new CpsFlowDefinition("if (env.BUILD_NUMBER == '1') { error 'sample' }", true));
        j.buildAndAssertStatus(Result.FAILURE, job);
        for (int i = 0; i < 4; i++) {
            j.buildAndAssertSuccess(job);
        }

        int maxScanned = MultiPipelineGraphViewAction.maxScanned;
        MultiPipelineGraphViewAction.maxScanned = 3;
        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            WebResponse first = runs(wc, "status=failure");
            assertThat(ids(first), empty());
            assertThat(first.getResponseHeaderValue("X-Next-Build"), is("2"));
            assertThat(first.getResponseHeaderValue("ETag"), nullValue());

            WebResponse rest = runs(wc, "status=failure&start=2");
            assertThat(ids(rest), contains("1"));
            assertThat(rest.getResponseHeaderValue("X-Next-Build"), nullValue());
            assertThat(rest.getResponseHeaderValue("ETag"), notNullValue());

            assertThat(
                    "a full page needs no continuing",
                    runs(wc, "limit=3").getResponseHeaderValue("X-Next-Build"),
                    nullValue());
        } finally {
            MultiPipelineGraphViewAction.maxScanned = maxScanned;
        }
    }

    private static final String RUNS = "job/example/multi-pipeline-graph/runs?";

    private static WebResponse runs(JenkinsRule.WebClient wc, String query) throws Exception {
        return wc.goTo(RUNS + query, "application/json").getWebResponse();
    }

    private static List<String> ids(JenkinsRule.WebClient wc, String query) throws Exception {
        return ids(runs(wc, query));
    }

    private static List<String> ids(WebResponse response) {
        JSONArray data = JSONObject.fromObject(response.getContentAsString()).getJSONArray("data");
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < data.size(); i++) {
            ids.add(data.getJSONObject(i).getString("id"));
        }
        return ids;
    }

    @Test
    void runsReturnsTheRequestedNumberOfBuilds() throws Exception {
        for (int i = 0; i < 12; i++) {
            j.buildAndAssertSuccess(job);
        }

        try (JenkinsRule.WebClient wc = j.createWebClient()) {
            String all = wc.goTo("job/example/multi-pipeline-graph/runs?limit=12", "application/json")
                    .getWebResponse()
                    .getContentAsString();
            String usual = wc.goTo("job/example/multi-pipeline-graph/runs", "application/json")
                    .getWebResponse()
                    .getContentAsString();
            assertThat(JSONObject.fromObject(all).getJSONArray("data").size(), is(12));
            assertThat(JSONObject.fromObject(usual).getJSONArray("data").size(), is(10));
            assertThat(
                    JSONObject.fromObject(usual)
                            .getJSONArray("data")
                            .getJSONObject(0)
                            .getBoolean("building"),
                    is(false));
        }
    }
}
