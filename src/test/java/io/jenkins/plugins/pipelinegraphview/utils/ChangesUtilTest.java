package io.jenkins.plugins.pipelinegraphview.utils;

import static org.junit.jupiter.api.Assertions.assertEquals;

import hudson.plugins.git.GitSCM;
import hudson.scm.ChangeLogSet;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.eclipse.jgit.api.Git;
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition;
import org.jenkinsci.plugins.workflow.job.WorkflowJob;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.jvnet.hudson.test.JenkinsRule;
import org.jvnet.hudson.test.junit.jupiter.WithJenkins;

@WithJenkins
class ChangesUtilTest {

    @TempDir
    Path repositories;

    @Test
    void getChanges_includesEveryRepository(JenkinsRule j) throws Exception {
        boolean allowLocalCheckout = GitSCM.ALLOW_LOCAL_CHECKOUT;
        GitSCM.ALLOW_LOCAL_CHECKOUT = true;
        try (Git library = createRepository("library");
                Git app = createRepository("app")) {
            WorkflowJob job = j.createProject(WorkflowJob.class, "job");
            job.setDefinition(new CpsFlowDefinition(
                    "node {\n" + checkout(library, "library") + checkout(app, "app") + "}", true));
            j.buildAndAssertSuccess(job);
            commit(library, "library change");
            commit(app, "app change");

            WorkflowRun run = j.buildAndAssertSuccess(job);

            assertEquals(
                    List.of("library change", "app change"),
                    ChangesUtil.getChanges(run).stream()
                            .map(ChangeLogSet.Entry::getMsg)
                            .toList());
        } finally {
            GitSCM.ALLOW_LOCAL_CHECKOUT = allowLocalCheckout;
        }
    }

    private Git createRepository(String name) throws Exception {
        Git git = Git.init()
                .setDirectory(repositories.resolve(name).toFile())
                .setInitialBranch("main")
                .call();
        commit(git, name + " created");
        return git;
    }

    private static void commit(Git git, String message) throws Exception {
        Files.writeString(git.getRepository().getWorkTree().toPath().resolve("file.txt"), message);
        git.add().addFilepattern("file.txt").call();
        git.commit()
                .setMessage(message)
                .setAuthor("test", "test@example.com")
                .setCommitter("test", "test@example.com")
                .setSign(false)
                .call();
    }

    private static String checkout(Git git, String directory) {
        String url = git.getRepository().getWorkTree().getAbsolutePath().replace('\\', '/');
        return "dir('" + directory + "') { checkout scmGit(branches: [[name: 'main']], userRemoteConfigs: [[url: '"
                + url + "']]) }\n";
    }
}
