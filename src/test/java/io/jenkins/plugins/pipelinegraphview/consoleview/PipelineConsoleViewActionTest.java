package io.jenkins.plugins.pipelinegraphview.consoleview;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.notNullValue;

import hudson.model.Result;
import hudson.model.User;
import io.jenkins.plugins.pipelinegraphview.PipelineGraphViewConfiguration;
import io.jenkins.plugins.pipelinegraphview.treescanner.PipelineNodeGraphAdapter;
import io.jenkins.plugins.pipelinegraphview.utils.FlowNodeWrapper;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineGraphViewCache;
import io.jenkins.plugins.pipelinegraphview.utils.TestUtils;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import jenkins.model.experimentalflags.UserExperimentalFlagsProperty;
import net.sf.json.JSONObject;
import org.htmlunit.WebRequest;
import org.htmlunit.WebResponse;
import org.htmlunit.html.DomElement;
import org.htmlunit.html.HtmlPage;
import org.htmlunit.util.UrlUtils;
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition;
import org.jenkinsci.plugins.workflow.cps.CpsFlowExecution;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.jenkinsci.plugins.workflow.test.steps.SemaphoreStep;
import org.junit.jupiter.api.Test;
import org.jvnet.hudson.test.Issue;
import org.jvnet.hudson.test.JenkinsRule;
import org.jvnet.hudson.test.LogRecorder;
import org.jvnet.hudson.test.junit.jupiter.WithJenkins;

@WithJenkins
class PipelineConsoleViewActionTest {
    @Issue("GH#224")
    @Test
    void getNodeExceptionTextWithScriptError(JenkinsRule j) throws Exception {
        WorkflowRun run =
                TestUtils.createAndRunJob(j, "hello_world_scripted", "simpleError.jenkinsfile", Result.FAILURE);

        PipelineNodeGraphAdapter builder = new PipelineNodeGraphAdapter(run);
        String stageId = TestUtils.getNodesByDisplayName(run, "A").get(0).getId();
        List<FlowNodeWrapper> stepNodes = builder.getStageSteps(stageId);
        FlowNodeWrapper errorStep = stepNodes.get(0);

        PipelineConsoleViewAction consoleAction = new PipelineConsoleViewAction(run);
        String message = consoleAction.getNodeExceptionText(errorStep.getId());
        assertThat(message, equalTo("This is an error"));
    }

    void shouldHaveConsoleText(JenkinsRule j, WorkflowRun run, String nodeId, String expectedText) throws IOException {
        try (var c = j.createWebClient()) {
            WebRequest req =
                    new WebRequest(UrlUtils.toUrlSafe(j.getURL() + run.getUrl() + "stages/log?nodeId=" + nodeId));
            WebResponse rsp = c.loadWebResponse(req);
            assertThat(rsp.getContentAsString(), equalTo(expectedText));
        }
    }

    @Issue("GH#947")
    @Test
    void getConsoleTextWithScriptError(JenkinsRule j) throws Exception {
        WorkflowRun run = TestUtils.createAndRunJob(
                j, "gh947_stage_mixed_result", "gh947_stage_mixed_result.jenkinsfile", Result.FAILURE);

        PipelineNodeGraphAdapter builder = new PipelineNodeGraphAdapter(run);
        String stageId = TestUtils.getNodesByDisplayName(run, "A").get(0).getId();
        List<FlowNodeWrapper> stepNodes = builder.getStageSteps(stageId);
        assertThat(stepNodes.size(), equalTo(3));

        shouldHaveConsoleText(j, run, stageId, "Hello world\nThis error is caught\nThis is a fatal error\n");
        shouldHaveConsoleText(j, run, stepNodes.get(0).getId(), "Hello world\n");
        shouldHaveConsoleText(j, run, stepNodes.get(1).getId(), "This error is caught");
        shouldHaveConsoleText(j, run, stepNodes.get(2).getId(), "This is a fatal error");
    }

    @Issue("GH#224")
    @Test
    void getNodeExceptionTextWithStepError(JenkinsRule j) throws Exception {
        WorkflowRun run =
                TestUtils.createAndRunJob(j, "exec_returns_error", "execStepReturnsError.jenkinsfile", Result.FAILURE);
        PipelineNodeGraphAdapter builder = new PipelineNodeGraphAdapter(run);
        String stageId =
                TestUtils.getNodesByDisplayName(run, "Say Hello").get(0).getId();
        List<FlowNodeWrapper> stepNodes = builder.getStageSteps(stageId);
        // There is an 'isUnix()' step before this.
        FlowNodeWrapper execStep = stepNodes.get(1);

        PipelineConsoleViewAction consoleAction = new PipelineConsoleViewAction(run);
        String message = consoleAction.getNodeExceptionText(execStep.getId());
        assertThat(message, equalTo("script returned exit code 1"));
    }

    @Issue("GH#1047")
    @Test
    void getBuildUrlResolvesLastXXX(JenkinsRule j) throws Exception {
        WorkflowRun run =
                TestUtils.createAndRunJob(j, "hello_world_scripted", "simpleError.jenkinsfile", Result.FAILURE);

        try (var c = j.createWebClient()) {
            HtmlPage page = c.goTo(run.getParent().getUrl() + "lastBuild/stages");
            DomElement root = page.getElementById("console-pipeline-root");
            assertThat(root, notNullValue());
            assertThat(root.getAttribute("data-current-run-path"), endsWith("/" + run.getNumber() + "/"));
            assertThat(
                    root.getAttribute("data-graph-cache-version"),
                    equalTo(String.valueOf(PipelineGraphViewCache.SCHEMA_VERSION)));
        }
    }

    @Test
    void onlyTheNewBuildPageTellsTheGraphItHasAConsole(JenkinsRule j) throws Exception {
        j.jenkins.setSecurityRealm(j.createDummySecurityRealm());
        PipelineGraphViewConfiguration.get().setShowGraphOnBuildPage(true);
        WorkflowRun run =
                TestUtils.createAndRunJob(j, "hello_world_scripted", "simpleError.jenkinsfile", Result.FAILURE);

        assertThat(graphOnBuildPage(j, run, true).getAttribute("data-console-on-page"), equalTo("true"));
        assertThat(graphOnBuildPage(j, run, false).hasAttribute("data-console-on-page"), equalTo(false));
    }

    private static DomElement graphOnBuildPage(JenkinsRule j, WorkflowRun run, boolean newBuildPage) throws Exception {
        String id = newBuildPage ? "alice" : "bob";
        User.getById(id, true)
                .addProperty(
                        new UserExperimentalFlagsProperty(Map.of("new-build-page.flag", String.valueOf(newBuildPage))));
        try (var c = j.createWebClient().login(id)) {
            c.getOptions().setThrowExceptionOnScriptError(false);
            DomElement graph = c.getPage(run).getElementById("graph");
            assertThat(graph, notNullValue());
            return graph;
        }
    }

    @Issue("GH#1313")
    @Test
    void exposesRunStartTimes(JenkinsRule j) throws Exception {
        WorkflowRun first =
                TestUtils.createAndRunJob(j, "hello_world_scripted", "simpleError.jenkinsfile", Result.FAILURE);
        WorkflowRun second = j.buildAndAssertStatus(Result.FAILURE, first.getParent());

        try (var c = j.createWebClient()) {
            HtmlPage page = c.goTo(second.getUrl() + "stages");
            DomElement root = page.getElementById("console-pipeline-root");
            assertThat(root, notNullValue());
            assertThat(
                    root.getAttribute("data-current-run-start-time"),
                    equalTo(String.valueOf(second.getStartTimeInMillis())));
            assertThat(
                    root.getAttribute("data-previous-run-start-time"),
                    equalTo(String.valueOf(first.getStartTimeInMillis())));
        }
    }

    @Issue("GH#847")
    @Test
    void previousRunIsLastCompletedRunWhenPreviousRunIsStillInProgress(JenkinsRule j) throws Exception {
        WorkflowJob job = j.createProject(WorkflowJob.class, "concurrent");
        job.setDefinition(new CpsFlowDefinition("stage('First') { semaphore 'first' }", true));
        SemaphoreStep.success("first/1", null);
        WorkflowRun completed = j.buildAndAssertSuccess(job);
        WorkflowRun inProgress = job.scheduleBuild2(0).waitForStart();
        SemaphoreStep.waitForStart("first/2", inProgress);
        WorkflowRun latest = job.scheduleBuild2(0).waitForStart();
        SemaphoreStep.waitForStart("first/3", latest);

        try (var c = j.createWebClient()) {
            DomElement root = c.goTo(latest.getUrl() + "stages").getElementById("console-pipeline-root");
            assertThat(root, notNullValue());
            assertThat(root.getAttribute("data-previous-run-path"), equalTo(j.contextPath + "/" + completed.getUrl()));
            assertThat(
                    root.getAttribute("data-previous-run-start-time"),
                    equalTo(String.valueOf(completed.getStartTimeInMillis())));
        }

        SemaphoreStep.success("first/2", null);
        SemaphoreStep.success("first/3", null);
        j.assertBuildStatusSuccess(j.waitForCompletion(inProgress));
        j.assertBuildStatusSuccess(j.waitForCompletion(latest));
    }

    @Issue("GH#1419")
    @Test
    void doRerunRedirectsToParametersPageWhenPasswordParametersAreUsed(JenkinsRule j) throws Exception {
        WorkflowRun first = TestUtils.createAndRunJob(
                j, "password_parameterized", "gh1419_passwordParameter.jenkinsfile", Result.SUCCESS);
        WorkflowJob job = first.getParent();
        // The first build only registers the parameter definitions, the second one gets the parameter values.
        WorkflowRun run = j.buildAndAssertSuccess(job);

        j.jenkins.setCrumbIssuer(null);

        try (var c = j.createWebClient()) {
            WebRequest request = new WebRequest(
                    UrlUtils.toUrlSafe(j.getURL() + run.getUrl() + "stages/rerun"), org.htmlunit.HttpMethod.POST);
            WebResponse rsp = c.loadWebResponse(request);
            assertThat(rsp.getStatusCode(), equalTo(200));

            JSONObject json = JSONObject.fromObject(rsp.getContentAsString());
            assertThat(json.getString("status"), equalTo("ok"));
            assertThat(
                    json.getJSONObject("data").getString("redirectUrl"),
                    equalTo(run.getUrl() + "rebuild/parameterized"));
        }
        assertThat(j.jenkins.getQueue().isEmpty(), equalTo(true));
        assertThat(job.getBuilds().size(), equalTo(2));
    }

    @Test
    void doRerunReturnsErrorWhenJobIsNotBuildable(JenkinsRule j) throws Exception {
        WorkflowRun run =
                TestUtils.createAndRunJob(j, "hello_world_scripted", "simpleError.jenkinsfile", Result.FAILURE);

        run.getParent().setDisabled(true);
        j.jenkins.setCrumbIssuer(null);

        try (var c = j.createWebClient()) {
            c.getOptions().setThrowExceptionOnFailingStatusCode(false);
            WebRequest request = new WebRequest(
                    UrlUtils.toUrlSafe(j.getURL() + run.getUrl() + "stages/rerun"), org.htmlunit.HttpMethod.POST);
            WebResponse rsp = c.loadWebResponse(request);
            // Before the fix this threw a NullPointerException (HTTP 500).
            // After the fix, errorJSON() returns HTTP 200 with an error JSON body.
            assertThat(rsp.getStatusCode(), equalTo(200));
        }
    }

    private static JSONObject getPauseState(JenkinsRule j, WorkflowRun run) throws Exception {
        try (var c = j.createWebClient()) {
            String body = c.goTo(run.getUrl() + "stages/pauseState", "application/json")
                    .getWebResponse()
                    .getContentAsString();
            return JSONObject.fromObject(body).getJSONObject("data");
        }
    }

    @Issue("GH#1591")
    @Test
    void pauseStateOfFinishedRunLoadedFromDiskLogsNoWarning(JenkinsRule j) throws Exception {
        WorkflowJob job = j.createProject(WorkflowJob.class, "gh1591");
        job.setDefinition(new CpsFlowDefinition("stage('Build') { error 'boom' }", true));
        j.buildAndAssertStatus(Result.FAILURE, job);

        // Drop the in-memory run so it is read back from disk, as after a controller restart
        job.onLoad(job.getParent(), job.getName());
        WorkflowRun reloaded = job.getBuildByNumber(1);

        try (LogRecorder logs =
                new LogRecorder().record(CpsFlowExecution.class, Level.WARNING).capture(10)) {
            JSONObject state = getPauseState(j, reloaded);

            assertThat(state.getBoolean("paused"), equalTo(false));
            assertThat(state.getBoolean("building"), equalTo(false));
            assertThat(logs.getRecords(), empty());
        }
    }

    @Test
    void pauseStateOfPausedRunningBuild(JenkinsRule j) throws Exception {
        WorkflowJob job = j.createProject(WorkflowJob.class, "paused");
        job.setDefinition(new CpsFlowDefinition("stage('Build') { semaphore 'wait' }", true));
        WorkflowRun run = job.scheduleBuild2(0).waitForStart();
        SemaphoreStep.waitForStart("wait/1", run);

        CpsFlowExecution execution = (CpsFlowExecution) run.getExecution();
        execution.pause(true);
        JSONObject paused = getPauseState(j, run);
        assertThat(paused.getBoolean("paused"), equalTo(true));
        assertThat(paused.getBoolean("building"), equalTo(true));

        execution.pause(false);
        JSONObject resumed = getPauseState(j, run);
        assertThat(resumed.getBoolean("paused"), equalTo(false));
        assertThat(resumed.getBoolean("building"), equalTo(true));

        SemaphoreStep.success("wait/1", null);
        j.assertBuildStatusSuccess(j.waitForCompletion(run));
    }

    @Test
    void getEarlyConsoleTextReturnsNotFoundWhenEmpty(JenkinsRule j) throws Exception {
        WorkflowJob job = j.createProject(WorkflowJob.class, "empty-log");
        job.setDefinition(new CpsFlowDefinition("", true));
        WorkflowRun run = j.buildAndAssertSuccess(job);
        java.nio.file.Files.writeString(run.getLogFile().toPath(), "");

        try (var c = j.createWebClient()) {
            c.getOptions().setThrowExceptionOnFailingStatusCode(false);
            WebRequest req = new WebRequest(UrlUtils.toUrlSafe(j.getURL() + run.getUrl() + "stages/earlyConsoleText"));
            WebResponse rsp = c.loadWebResponse(req);
            assertThat(rsp.getStatusCode(), equalTo(404));
            assertThat(rsp.getContentAsString(), equalTo("No early console text found."));
        }
    }
}
