package io.jenkins.plugins.pipelinegraphview.consoleview;

import static org.awaitility.Awaitility.await;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.emptyString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import hudson.model.Item;
import jenkins.model.Jenkins;
import org.htmlunit.WebRequest;
import org.htmlunit.WebResponse;
import org.htmlunit.util.UrlUtils;
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.jenkinsci.plugins.workflow.support.steps.input.InputAction;
import org.jenkinsci.plugins.workflow.test.steps.SemaphoreStep;
import org.junit.jupiter.api.Test;
import org.jvnet.hudson.test.Issue;
import org.jvnet.hudson.test.JenkinsRule;
import org.jvnet.hudson.test.MockAuthorizationStrategy;
import org.jvnet.hudson.test.junit.jupiter.WithJenkins;

@WithJenkins
@Issue("GH#997")
class AllStepsEtagTest {

    // Live graphs are cached by run id beyond each test's Jenkins, so each test uses its own job name.
    private static WorkflowRun startAndWaitFor(JenkinsRule j, String jobName, String script, String semaphore)
            throws Exception {
        WorkflowJob job = j.createProject(WorkflowJob.class, jobName);
        job.setDefinition(new CpsFlowDefinition(script, true));
        WorkflowRun run = job.scheduleBuild2(0).waitForStart();
        SemaphoreStep.waitForStart(semaphore, run);
        return run;
    }

    private static WebResponse getAllSteps(JenkinsRule.WebClient c, JenkinsRule j, WorkflowRun run, String ifNoneMatch)
            throws Exception {
        WebRequest req = new WebRequest(UrlUtils.toUrlSafe(j.getURL() + run.getUrl() + "stages/allSteps"));
        if (ifNoneMatch != null) {
            req.setAdditionalHeader("If-None-Match", ifNoneMatch);
        }
        return c.loadWebResponse(req);
    }

    @Test
    void inProgressRunReturnsEtagAndAllowsRevalidation(JenkinsRule j) throws Exception {
        WorkflowRun run = startAndWaitFor(j, "etag_header", "stage('A') { semaphore 'wait' }", "wait/1");

        try (var c = j.createWebClient()) {
            WebResponse rsp = getAllSteps(c, j, run, null);
            assertThat(rsp.getStatusCode(), equalTo(200));
            assertThat(rsp.getResponseHeaderValue("ETag"), notNullValue());
            // no-store would stop the browser from revalidating with If-None-Match
            String cacheControl = rsp.getResponseHeaderValue("Cache-Control");
            assertThat(cacheControl, containsString("no-cache"));
            assertThat(cacheControl, not(containsString("no-store")));
        }

        SemaphoreStep.success("wait/1", null);
        j.waitForCompletion(run);
    }

    @Test
    void unchangedInProgressRunReturnsNotModified(JenkinsRule j) throws Exception {
        WorkflowRun run = startAndWaitFor(j, "etag_unchanged", "stage('A') { semaphore 'wait' }", "wait/1");

        try (var c = j.createWebClient()) {
            String etag = getAllSteps(c, j, run, null).getResponseHeaderValue("ETag");
            assertThat(etag, notNullValue());

            WebResponse second = getAllSteps(c, j, run, etag);
            assertThat(second.getStatusCode(), equalTo(304));
            assertThat(second.getContentAsString(), emptyString());
        }

        SemaphoreStep.success("wait/1", null);
        j.waitForCompletion(run);
    }

    @Test
    void newStepChangesEtag(JenkinsRule j) throws Exception {
        WorkflowRun run = startAndWaitFor(
                j, "etag_new_step", "stage('A') { semaphore 'first'; echo 'between'; semaphore 'second' }", "first/1");

        try (var c = j.createWebClient()) {
            String before = getAllSteps(c, j, run, null).getResponseHeaderValue("ETag");
            assertThat(before, notNullValue());

            SemaphoreStep.success("first/1", null);
            SemaphoreStep.waitForStart("second/1", run);

            WebResponse after = getAllSteps(c, j, run, before);
            assertThat(after.getStatusCode(), equalTo(200));
            assertThat(after.getContentAsString(), containsString("between"));
            assertThat(after.getResponseHeaderValue("ETag"), notNullValue());
            assertThat(after.getResponseHeaderValue("ETag"), not(equalTo(before)));
        }

        SemaphoreStep.success("second/1", null);
        j.waitForCompletion(run);
    }

    @Test
    void unknownEtagReturnsFullResponse(JenkinsRule j) throws Exception {
        WorkflowRun run = startAndWaitFor(j, "etag_unknown", "stage('A') { semaphore 'wait' }", "wait/1");

        try (var c = j.createWebClient()) {
            WebResponse rsp = getAllSteps(c, j, run, "\"not-a-real-etag\"");
            assertThat(rsp.getStatusCode(), equalTo(200));
            assertThat(rsp.getContentAsString(), not(emptyString()));
        }

        SemaphoreStep.success("wait/1", null);
        j.waitForCompletion(run);
    }

    // The JSON depends on the user's permissions on pending inputs, so a cached response must not be
    // reused across users.
    @Test
    void etagDependsOnUser(JenkinsRule j) throws Exception {
        j.jenkins.setSecurityRealm(j.createDummySecurityRealm());
        j.jenkins.setAuthorizationStrategy(new MockAuthorizationStrategy()
                .grant(Jenkins.READ, Item.READ)
                .everywhere()
                .toEveryone());
        WorkflowRun run = startAndWaitFor(j, "etag_user", "stage('A') { semaphore 'wait' }", "wait/1");

        try (var alice = j.createWebClient().login("alice");
                var bob = j.createWebClient().login("bob")) {
            String aliceEtag = getAllSteps(alice, j, run, null).getResponseHeaderValue("ETag");
            assertThat(aliceEtag, notNullValue());

            WebResponse bobRsp = getAllSteps(bob, j, run, aliceEtag);
            assertThat(bobRsp.getStatusCode(), equalTo(200));
            assertThat(bobRsp.getResponseHeaderValue("ETag"), not(equalTo(aliceEtag)));
        }

        SemaphoreStep.success("wait/1", null);
        j.waitForCompletion(run);
    }

    // An admin can change a user's permissions while the run waits at an input. The graph doesn't
    // change, but canProceed in the response does, so the old ETag must not get a 304.
    @Test
    void inputPermissionChangeChangesEtag(JenkinsRule j) throws Exception {
        j.jenkins.setSecurityRealm(j.createDummySecurityRealm());
        j.jenkins.setAuthorizationStrategy(new MockAuthorizationStrategy()
                .grant(Jenkins.READ, Item.READ, Item.BUILD)
                .everywhere()
                .to("bob"));
        WorkflowJob job = j.createProject(WorkflowJob.class, "etag_input_permissions");
        job.setDefinition(new CpsFlowDefinition("stage('A') { input id: 'Approve', message: 'Approve?' }", true));
        WorkflowRun run = job.scheduleBuild2(0).waitForStart();
        await().until(() -> run.getAction(InputAction.class) != null
                && run.getAction(InputAction.class).getExecutions().size() == 1);

        try (var bob = j.createWebClient().login("bob")) {
            WebResponse before = getAllSteps(bob, j, run, null);
            assertThat(before.getContentAsString(), containsString("\"canProceed\":true"));
            String etag = before.getResponseHeaderValue("ETag");
            assertThat(etag, notNullValue());

            j.jenkins.setAuthorizationStrategy(new MockAuthorizationStrategy()
                    .grant(Jenkins.READ, Item.READ)
                    .everywhere()
                    .to("bob"));

            WebResponse after = getAllSteps(bob, j, run, etag);
            assertThat(after.getStatusCode(), equalTo(200));
            assertThat(after.getContentAsString(), containsString("\"canProceed\":false"));
            assertThat(after.getResponseHeaderValue("ETag"), not(equalTo(etag)));
        }

        run.getAction(InputAction.class).getExecution("Approve").proceed(null);
        j.waitForCompletion(run);
    }

    // Completed runs keep the existing immutable caching and need no ETag.
    @Test
    void completedRunKeepsImmutableCaching(JenkinsRule j) throws Exception {
        WorkflowJob job = j.createProject(WorkflowJob.class, "etag_completed");
        job.setDefinition(new CpsFlowDefinition("stage('A') { echo 'done' }", true));
        WorkflowRun run = j.buildAndAssertSuccess(job);

        try (var c = j.createWebClient()) {
            WebResponse rsp = getAllSteps(c, j, run, null);
            assertThat(rsp.getStatusCode(), equalTo(200));
            assertThat(rsp.getResponseHeaderValue("Cache-Control"), containsString("immutable"));
            assertThat(rsp.getResponseHeaderValue("ETag"), nullValue());
        }
    }
}
