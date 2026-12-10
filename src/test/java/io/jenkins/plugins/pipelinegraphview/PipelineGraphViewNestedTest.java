package io.jenkins.plugins.pipelinegraphview;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.equalTo;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.junit.UsePlaywright;
import hudson.model.Result;
import io.jenkins.plugins.casc.misc.ConfiguredWithCode;
import io.jenkins.plugins.casc.misc.JenkinsConfiguredWithCodeRule;
import io.jenkins.plugins.casc.misc.junit.jupiter.WithJenkinsConfiguredWithCode;
import io.jenkins.plugins.pipelinegraphview.playwright.ManageAppearancePage;
import io.jenkins.plugins.pipelinegraphview.playwright.PipelineJobPage;
import io.jenkins.plugins.pipelinegraphview.playwright.PlaywrightConfig;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineState;
import io.jenkins.plugins.pipelinegraphview.utils.TestUtils;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.jenkinsci.plugins.workflow.test.steps.SemaphoreStep;
import org.junit.jupiter.api.Test;
import org.jvnet.hudson.test.Issue;

@WithJenkinsConfiguredWithCode
@UsePlaywright(PlaywrightConfig.class)
class PipelineGraphViewNestedTest {
    // Code generation can be generated against local using to give an idea of what commands to use
    // mvn exec:java -e -D exec.mainClass="com.microsoft.playwright.CLI" -Dexec.classpathScope=test -Dexec.args="codegen
    // http://localhost:8080/jenkins

    @Test
    void smokeTest(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "Integration Tests";
        WorkflowRun run = TestUtils.createAndRunJob(j, name, "smokeTest.jenkinsfile", Result.FAILURE);

        new ManageAppearancePage(p, j.jenkins.getRootUrl())
                .goTo()
                .displayPipelineOnBuildPage()
                .displayPipelineOnJobPage()
                .setPipelineGraphAsConsoleProvider()
                .displayNamesOnStageViewByDefault()
                .displayDurationsOnStageViewByDefault()
                .save();

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .hasStages(5, /*A*/ "Checkout", "Test", /*B*/ "Build", "B1", "B2")
                .hasStagesInBuildsList(1, "Parallel")
                .goToBuild()
                .hasStagesInGraph(6, /*A*/ "Checkout", "A1", "A2", /*B*/ "Build", "B1", "B2")
                .goToPipelineOverview()
                .hasStagesInGraph(6, /*A*/ "Checkout", "A1", "A2", /*B*/ "Build", "B1", "B2")
                .searchForStage("Test")
                .selectStageInTree("Test")
                .stageIsSelectedInLogs("Test")
                .clearSearch()
                .selectStageInGraph("B1")
                .stageIsSelected("B1")
                .stageIsSelectedInLogs("B1")
                .stageHasSteps("Test B1", "Sleep", "Determine current directory")
                .stepContainsText("Sleep", "Sleeping for 1 ms")
                .stageHasState("Checkout", PipelineState.SUCCESS)
                .clearSearch()
                .filterBy(PipelineState.UNSTABLE)
                .stageIsVisibleInTree("B2")
                .filterBy(PipelineState.FAILURE)
                .stageIsVisibleInTree("B2")
                .stageIsVisibleInTree("A2")
                .resetFilter()
                .stageIsVisibleInTree("Checkout")
                .stageIsVisibleInTree("A2")
                .stageIsVisibleInTree("B2");
    }

    @Issue("GH#797")
    @Test
    @ConfiguredWithCode("configure-appearance.yml")
    void runningStageSelected(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "gh797";
        WorkflowRun run = TestUtils.createAndRunJobNoWait(j, name, "gh797_errorAndContinueWithWait.jenkinsfile")
                .waitForStart();
        SemaphoreStep.waitForStart("wait/1", run);

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .hasStagesInGraph(2, "Caught1", "Runs1")
                .stageIsVisibleInTree("Parallel1")
                .stageIsVisibleInTree("Runs1")
                .stageIsSelected("Runs1");

        SemaphoreStep.success("wait/1", run);
        j.assertBuildStatus(Result.SUCCESS, j.waitForCompletion(run));
    }

    @Test
    @ConfiguredWithCode("configure-appearance.yml")
    void failedStageSelected(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "Pipeline Success Error Caught";
        WorkflowRun run = TestUtils.createAndRunJob(j, name, "gh797_errorAndContinue.jenkinsfile", Result.SUCCESS);

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .hasStagesInGraph(2, "Caught1", "Runs1")
                .stageIsVisibleInTree("Parallel1")
                .stageIsVisibleInTree("Caught1")
                .stageIsVisibleInTree("Runs1")
                .stageIsSelected("Caught1");
    }

    @Issue("GH#815")
    @Test
    @ConfiguredWithCode("configure-appearance.yml")
    void nestedStage(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "Nested Stage";
        WorkflowRun run = TestUtils.createAndRunJob(j, name, "gh815_nestedStage.jenkinsfile", Result.SUCCESS);

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .hasStages(2, "Parent", "Child")
                .hasStagesInBuildsList(1, "Parent");
    }

    @Issue("GH#817")
    @Test
    @ConfiguredWithCode("configure-appearance.yml")
    void unicodePlainTextLogs(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "Stage with Emoji";
        WorkflowRun run = TestUtils.createAndRunJob(j, name, "gh817_unicodePlainTextLogs.jenkinsfile", Result.SUCCESS);

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .hasStagesInGraph(1, "echo")
                .selectStageInGraph("echo")
                .stageHasSteps("\uD83D\uDE00")
                .stepContainsText("\uD83D\uDE00", "\uD83D\uDE00");
    }

    @Issue("GH#744")
    @Test
    @ConfiguredWithCode("configure-appearance.yml")
    void searchOffScreen(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "gh744";
        WorkflowRun run = TestUtils.createAndRunJob(j, name, "gh744_searchOffScreen.jenkinsfile", Result.SUCCESS);

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .hasStagesInGraph(1, "Stage")
                .selectStageInGraph("Stage")
                .stageHasSteps("Print Message")
                .stepContainsText("Print Message", "Hello, world 1!")
                .stepContainsText("Print Message", "Hello, world 1000!")
                .scrollToText("Hello, world 1!")
                .scrollToText("Hello, world 1000!")
                .scrollToText("Hello, world 1!");
    }

    @Test
    @ConfiguredWithCode("configure-appearance.yml")
    void errorWithMessage(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "gh1169_errorWithMessage";
        WorkflowRun run = TestUtils.createAndRunJob(j, name, "gh1169_errorWithMessage.jenkinsfile", Result.FAILURE);

        // Note that the locator used in stageHasSteps accumulates the error step's message text content into the found
        // step name so we just check that instead of also calling stepContainText
        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .hasStagesInGraph(1, "Stage")
                .selectStageInGraph("Stage")
                .stageHasSteps("Error signalError");
    }

    @Issue("GH#1169")
    @Test
    @ConfiguredWithCode("configure-appearance.yml")
    void errorWithNoMessage(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "gh1169";
        WorkflowRun run = TestUtils.createAndRunJob(j, name, "gh1169_errorWithNoMessage.jenkinsfile", Result.FAILURE);

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .hasStagesInGraph(1, "Stage")
                .selectStageInGraph("Stage")
                .stageHasSteps("Error signal")
                .stepDoesNotContainText("Error signal", "null");
    }

    @Issue("GH#789")
    @Test
    void collapseNestedStages(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "Collapse Nested";
        WorkflowRun run = TestUtils.createAndRunJob(j, name, "gh789_nestedWithParallel.jenkinsfile", Result.SUCCESS);

        new ManageAppearancePage(p, j.jenkins.getRootUrl())
                .goTo()
                .displayPipelineOnBuildPage()
                .displayPipelineOnJobPage()
                .setPipelineGraphAsConsoleProvider()
                .displayNamesOnStageViewByDefault()
                .save();

        // Nested and parallel stages should be visible in the tree for log access.
        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .stageIsVisibleInTree("build")
                .stageIsVisibleInTree("parallel-build")
                .stageIsVisibleInTree("post");
    }

    @Issue("GH#1313")
    @Test
    @ConfiguredWithCode("configure-appearance.yml")
    void cacheBustOnRecreate(Page p, JenkinsConfiguredWithCodeRule j) throws Exception {
        String name = "gh1313";

        WorkflowRun run = TestUtils.createAndRunJob(j, name, "gh797_errorAndContinue.jenkinsfile", Result.SUCCESS);
        assertThat(run.getNumber(), equalTo(1));
        String firstURL = run.getUrl();

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .hasStagesInGraph(2, "Caught1", "Runs1")
                .stageIsVisibleInTree("Parallel1")
                .stageIsVisibleInTree("Caught1")
                .stageIsVisibleInTree("Runs1")
                .stageIsSelected("Caught1");

        run.getParent().delete();

        run = TestUtils.createAndRunJob(j, name, "gh1169_errorWithMessage.jenkinsfile", Result.FAILURE);
        assertThat(run.getNumber(), equalTo(1)); // reused
        assertThat(run.getUrl(), equalTo(firstURL)); // reused

        new PipelineJobPage(p, run.getParent())
                .goTo()
                .hasBuilds(1)
                .nthBuild(0)
                .goToBuild()
                .goToPipelineOverview()
                .hasStagesInGraph(1, "Stage")
                .selectStageInGraph("Stage")
                .stageHasSteps("Error signalError");
    }
}
