package io.jenkins.plugins.pipelinegraphview.playwright;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.microsoft.playwright.Locator;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.AriaRole;
import io.jenkins.plugins.pipelinegraphview.utils.PipelineState;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class PipelineOverviewPage extends JenkinsPage<PipelineOverviewPage> {
    private static final Logger log = LoggerFactory.getLogger(PipelineOverviewPage.class);
    private final String buildName;
    private final PipelineGraph graph;
    private final OverviewTree tree;
    private final PipelineConsole logs;
    private final String jobUrl;

    public PipelineOverviewPage(Page page, String jobUrl, String buildName) {
        super(page, jobUrl + "stages/");
        this.buildName = buildName;
        this.jobUrl = jobUrl;
        graph = new PipelineGraph(page.locator(".PWGx-PipelineGraph-container"));
        tree = new OverviewTree(page.locator("#tree-view-pane"));
        logs = new PipelineConsole(page.locator("#stage-view-pane"));
    }

    @Override
    PipelineOverviewPage waitForLoaded() {
        super.waitForLoaded();

        Locator heading = page.getByRole(
                AriaRole.HEADING, new Page.GetByRoleOptions().setLevel(1).setName(buildName));
        assertThat(heading).isVisible();
        assertThat(page.locator("#console-pipeline-root")).isVisible();
        graph.isVisible();
        tree.isVisible();
        logs.isVisible();

        return this;
    }

    public PipelineOverviewPage hasStagesInGraph(int count, String... stages) {
        graph.hasStages(count, stages);
        return this;
    }

    public PipelineOverviewPage stageIsSelected(String stage) {
        return stageIsSelectedInGraph(stage).stageIsSelectedInTree(stage).stageIsSelectedInLogs(stage);
    }

    public PipelineOverviewPage stageIsSelectedInGraph(String stage) {
        graph.stageIsSelected(stage);
        return this;
    }

    public PipelineOverviewPage stageIsSelectedInTree(String stage) {
        tree.stageIsSelected(stage);
        return this;
    }

    public PipelineOverviewPage stageIsSelectedInLogs(String stage) {
        logs.stageIsSelected(stage);
        return this;
    }

    public PipelineOverviewPage stageIsInViewInGraph(String stage) {
        graph.stageIsInView(stage);
        return this;
    }

    public PipelineOverviewPage stageIsInViewInTree(String stage) {
        tree.stageIsInView(stage);
        return this;
    }

    public PipelineOverviewPage graphResetIsEnabled(boolean enabled) {
        graph.resetIsEnabled(enabled);
        return this;
    }

    public PipelineOverviewPage resetGraph() {
        graph.reset();
        return this;
    }

    public PipelineOverviewPage scrollGraph(double deltaX, double deltaY) {
        graph.scroll(deltaX, deltaY);
        return this;
    }

    public PipelineOverviewPage graphHasTransform(String positionX, String scale) {
        graph.hasTransform(positionX, scale);
        return this;
    }

    public PipelineOverviewPage selectStageInGraph(String stage) {
        graph.selectStage(stage);
        return this;
    }

    public PipelineOverviewPage selectStageInTree(String stage) {
        tree.selectStage(stage);
        return this;
    }

    public PipelineOverviewPage searchForStage(String stage) {
        tree.searchForStage(stage);
        return this;
    }

    public PipelineOverviewPage stepContainsText(String stepName, String textToFind) {
        logs.stepContainsText(stepName, textToFind);
        return this;
    }

    public PipelineOverviewPage stepDoesNotContainText(String stepName, String textToNotFind) {
        logs.stepDoesNotContainText(stepName, textToNotFind);
        return this;
    }

    public PipelineOverviewPage stageHasSteps(String step, String... additional) {
        logs.stageHasSteps(step, additional);
        return this;
    }

    public PipelineOverviewPage stageHasState(String stage, PipelineState state) {
        return stageHasStateInGraph(stage, state)
                .stageHasStateInTree(stage, state)
                .stageHasStateInLogs(stage, state);
    }

    public PipelineOverviewPage stageHasStateInGraph(String stage, PipelineState state) {
        graph.stageHasState(stage, state);
        return this;
    }

    public PipelineOverviewPage stageHasStateInTree(String stage, PipelineState state) {
        tree.searchForStage(stage);
        tree.stageHasState(stage, state);
        return this;
    }

    public PipelineOverviewPage stageHasStateInLogs(String stage, PipelineState state) {
        // ensure that it is selected
        tree.searchForStage(stage);
        tree.selectStage(stage);
        logs.stageHasState(stage, state);
        return this;
    }

    public InputDialog openInputDialog() {
        page.locator(".input-step-dialog-opener").first().click();
        return new InputDialog(page).waitForLoaded();
    }

    public PipelineOverviewPage clickProceed() {
        tree.clickProceed();
        return this;
    }

    public PipelineOverviewPage clearSearch() {
        tree.clearSearch();
        return this;
    }

    public PipelineOverviewPage filterBy(PipelineState filter) {
        tree.filterBy(filter);
        return this;
    }

    public PipelineOverviewPage resetFilter() {
        tree.resetFilter();
        return this;
    }

    public PipelineOverviewPage stageIsVisibleInTree(String stage) {
        tree.stageIsVisible(stage);
        return this;
    }

    public PipelineOverviewPage configure() {
        page.click("#console-pipeline-overflow-root");
        page.getByRole(AriaRole.LINK, new Page.GetByRoleOptions().setName("Configure"))
                .click();
        return this;
    }

    public PipelineOverviewPage cancel() {
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Cancel"))
                .click();
        Locator dialog = page.getByRole(AriaRole.DIALOG);
        dialog.getByText("Yes").click();
        assertThat(dialog).isHidden();
        return this;
    }

    public PipelineOverviewPage pause() {
        // Click the pause menu item in the cancel overflow dropdown
        Locator pauseMenuItem = page.locator("#pgv-pause");
        pauseMenuItem.click();
        // Wait for the menu item to be hidden after pause
        assertThat(pauseMenuItem).isHidden();
        return this;
    }

    public PipelineOverviewPage resume() {
        // Click the resume menu item in the cancel overflow dropdown
        Locator resumeMenuItem = page.locator("#pgv-resume");
        resumeMenuItem.click();
        // Wait for the menu item to be hidden after resume
        assertThat(resumeMenuItem).isHidden();
        return this;
    }

    public PipelineOverviewPage rerun() {
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Rerun"))
                .click();
        return this;
    }

    public PipelineOverviewPage replay() {
        clickRerunAction("Replay");
        return this;
    }

    public PipelineOverviewPage rebuild() {
        clickRerunAction("Rebuild");
        return this;
    }

    public PipelineOverviewPage restartFromStage() {
        clickRerunAction("Restart from Stage");
        return this;
    }

    private void clickRerunAction(String name) {
        Locator action = page.getByRole(AriaRole.LINK, new Page.GetByRoleOptions().setName(name));
        Locator appBarOverflow = page.getByTestId("app-bar-overflow-button");
        if (appBarOverflow.count() == 0) {
            page.click("#pgv-rerun-overflow");
            action.click();
            return;
        }
        if (page.locator(".app-build-bar__controls")
                        .getByRole(AriaRole.LINK, new Locator.GetByRoleOptions().setName(name))
                        .count()
                == 0) {
            appBarOverflow.click();
        }
        action.click();
    }

    public PipelineOverviewPage scrollToText(String text) {
        logs.scrollToText(text);
        return this;
    }

    public PipelineOverviewPage logHasLinkStartingWith(String href) {
        assertThat(page.locator("#stage-view-pane .console-text a[href^='" + href + "']"))
                .isVisible();
        return this;
    }

    public PipelineOverviewPage pageDoesNotScrollHorizontally() {
        Object overflow =
                page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth");
        assertEquals(0, ((Number) overflow).intValue(), "Page is wider than the viewport");
        return this;
    }

    public PipelineOverviewPage buildStepLinkHasStagesSuffix() {
        logs.buildStepLinkHasStagesSuffix();
        return this;
    }

    public PipelineOverviewPage downstreamBuildsDialogLinksTo(String buildName, String href) {
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("1 downstream build"))
                .click();
        Locator link = page.getByRole(AriaRole.DIALOG)
                .getByRole(AriaRole.LINK)
                .filter(new Locator.FilterOptions().setHasText(buildName));
        assertThat(link).hasAttribute("href", href);
        return this;
    }
}
