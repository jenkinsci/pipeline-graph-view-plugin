package io.jenkins.plugins.pipelinegraphview.consoleview;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.equalTo;

import hudson.model.Result;
import io.jenkins.plugins.pipelinegraphview.utils.TestUtils;
import net.sf.json.JSONObject;
import org.htmlunit.WebRequest;
import org.htmlunit.WebResponse;
import org.htmlunit.util.UrlUtils;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.junit.jupiter.api.Test;
import org.jvnet.hudson.test.JenkinsRule;
import org.jvnet.hudson.test.junit.jupiter.WithJenkins;

@WithJenkins
class NextBuildTest {

    @Test
    void answersAnInvalidQueueIdWithAnError(JenkinsRule j) throws Exception {
        WorkflowRun run =
                TestUtils.createAndRunJob(j, "hello_world", "helloWorldScriptedPipeline.jenkinsfile", Result.SUCCESS);

        for (String queueId : new String[] {"abc", "99999999999999999999"}) {
            JSONObject json = nextBuild(j, run, queueId);
            assertThat(json.getString("status"), equalTo("error"));
            assertThat(json.getString("message"), equalTo("queueId must be a number"));
        }
    }

    @Test
    void answersAQueueIdWithoutABuild(JenkinsRule j) throws Exception {
        WorkflowRun run =
                TestUtils.createAndRunJob(j, "hello_world", "helloWorldScriptedPipeline.jenkinsfile", Result.SUCCESS);

        JSONObject json = nextBuild(j, run, "12345");
        assertThat(json.getString("status"), equalTo("ok"));
    }

    private static JSONObject nextBuild(JenkinsRule j, WorkflowRun run, String queueId) throws Exception {
        try (var c = j.createWebClient()) {
            c.getOptions().setThrowExceptionOnFailingStatusCode(false);
            WebResponse rsp = c.loadWebResponse(new WebRequest(
                    UrlUtils.toUrlSafe(j.getURL() + run.getUrl() + "stages/nextBuild?queueId=" + queueId)));
            assertThat(rsp.getContentAsString(), rsp.getStatusCode(), equalTo(200));
            return JSONObject.fromObject(rsp.getContentAsString());
        }
    }
}
