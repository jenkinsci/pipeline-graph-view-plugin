package io.jenkins.plugins.pipelinegraphview.utils;

import com.fasterxml.jackson.annotation.JsonCreator;
import edu.umd.cs.findbugs.annotations.CheckForNull;
import java.util.ArrayList;
import java.util.List;

public class PipelineStepList {

    public final List<PipelineStep> steps;
    public final boolean runIsComplete;

    /** The node that failed or aborted the run, or null if none is known, e.g. for a successful run. */
    @CheckForNull
    public final String failedNodeId;

    public PipelineStepList(boolean runIsComplete) {
        this(new ArrayList<>(), runIsComplete, null);
    }

    public PipelineStepList(List<PipelineStep> steps, boolean runIsComplete) {
        this(steps, runIsComplete, null);
    }

    @JsonCreator
    public PipelineStepList(List<PipelineStep> steps, boolean runIsComplete, @CheckForNull String failedNodeId) {
        this.steps = steps;
        this.runIsComplete = runIsComplete;
        this.failedNodeId = failedNodeId;
    }

    /* Sorts the list of PipelineSteps by stageId and Id. */
    public void sort() {
        this.steps.sort((lhs, rhs) -> {
            int cmp = Integer.compare(lhs.stageIdAsInt, rhs.stageIdAsInt);
            if (cmp != 0) {
                return cmp;
            }
            return Integer.compare(lhs.idAsInt, rhs.idAsInt);
        });
    }

    public void addAll(List<PipelineStep> steps) {
        this.steps.addAll(steps);
    }
}
