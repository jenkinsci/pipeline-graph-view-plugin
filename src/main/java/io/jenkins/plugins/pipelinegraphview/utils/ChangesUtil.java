package io.jenkins.plugins.pipelinegraphview.utils;

import hudson.scm.ChangeLogSet;
import java.util.*;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;

public class ChangesUtil {

    public static List<ChangeLogSet.Entry> getChanges(WorkflowRun run) {
        return run.getChangeSets().stream()
                .flatMap(changeSet -> Arrays.stream(changeSet.getItems()))
                .map(ChangeLogSet.Entry.class::cast)
                .toList();
    }
}
