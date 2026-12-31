package io.jenkins.plugins.pipelinegraphview.utils;

import edu.umd.cs.findbugs.annotations.CheckForNull;
import hudson.model.Run;
import io.jenkins.plugins.pipelinegraphview.consoleview.PipelineConsoleViewAction;
import io.jenkins.plugins.pipelinegraphview.livestate.LiveGraphCacheKey;
import io.jenkins.plugins.pipelinegraphview.livestate.LiveGraphRegistry;
import io.jenkins.plugins.pipelinegraphview.livestate.LiveGraphSnapshot;
import io.jenkins.plugins.pipelinegraphview.treescanner.PipelineNodeGraphAdapter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jenkinsci.plugins.workflow.actions.ErrorAction;
import org.jenkinsci.plugins.workflow.flow.FlowExecution;
import org.jenkinsci.plugins.workflow.graph.FlowNode;
import org.jenkinsci.plugins.workflow.job.WorkflowRun;
import org.kohsuke.accmod.Restricted;
import org.kohsuke.accmod.restrictions.NoExternalUse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class PipelineStepApi {
    private static final Logger logger = LoggerFactory.getLogger(PipelineStepApi.class);
    private final transient WorkflowRun run;

    public PipelineStepApi(WorkflowRun run) {
        this.run = run;
    }

    private List<PipelineStep> parseSteps(
            List<FlowNodeWrapper> stepNodes,
            String stageId,
            @CheckForNull Set<String> hideFromViewBlockStartIds,
            @CheckForNull Map<String, List<String>> enclosingIdsByNodeId) {
        if (logger.isDebugEnabled()) {
            logger.debug("PipelineStepApi parsing {} steps for stage {}", stepNodes.size(), stageId);
        }
        return stepNodes.stream()
                .map(flowNodeWrapper -> {
                    String displayName = flowNodeWrapper.getDisplayName();
                    String title = "";
                    if (flowNodeWrapper.getType() == FlowNodeWrapper.NodeType.UNHANDLED_EXCEPTION) {
                        displayName = "Pipeline error";
                    } else {
                        String stepArguments = flowNodeWrapper.getArgumentsAsString();
                        if (stepArguments != null && !stepArguments.isEmpty()) {
                            displayName = stepArguments;
                            title = flowNodeWrapper.getStepDisplayName();
                        }
                        // Use the step label as the displayName if set
                        String labelDisplayName = flowNodeWrapper.getLabelDisplayName();
                        if (labelDisplayName != null && !labelDisplayName.isEmpty()) {
                            displayName = labelDisplayName;
                            title = "";
                        }
                    }
                    // Remove non-printable chars (e.g. ANSI color codes).
                    logger.debug("DisplayName Before: '{}'.", displayName);
                    displayName = cleanTextContent(displayName);
                    logger.debug("DisplayName After: '{}'.", displayName);

                    // Ignore certain titles
                    if (!displayName.isBlank()) {
                        if (title.equals("Shell Script") || title.equals("Print Message")) {
                            title = "";
                        }
                    }

                    Map<String, Object> flags =
                            resolveFlags(flowNodeWrapper, hideFromViewBlockStartIds, enclosingIdsByNodeId);

                    return new PipelineStep(
                            flowNodeWrapper.getId(),
                            displayName,
                            PipelineState.of(flowNodeWrapper.getStatus()),
                            flowNodeWrapper.getType().name(),
                            title,
                            stageId,
                            PipelineInputStep.of(flowNodeWrapper.getInputStep()),
                            mapBuildStep(flowNodeWrapper.getDownstreamBuildRun()),
                            flowNodeWrapper.getTiming(),
                            flags);
                })
                .collect(Collectors.toList());
    }

    /**
     * Derives per-step feature flags from the snapshot-provided sets when available, falling
     * back to {@link FlowNodeWrapper#getFeatureFlags()}. The fallback walks each step's
     * enclosing blocks through FlowNode storage, which contends with the running build's
     * write lock.
     */
    private static Map<String, Object> resolveFlags(
            FlowNodeWrapper wrapper,
            @CheckForNull Set<String> hideFromViewBlockStartIds,
            @CheckForNull Map<String, List<String>> enclosingIdsByNodeId) {
        if (hideFromViewBlockStartIds != null && enclosingIdsByNodeId != null) {
            Map<String, Object> flags = new HashMap<>();
            List<String> enclosing = enclosingIdsByNodeId.get(wrapper.getId());
            if (enclosing != null) {
                for (String id : enclosing) {
                    if (hideFromViewBlockStartIds.contains(id)) {
                        flags.put("hidden", Boolean.TRUE);
                        break;
                    }
                }
            }
            return flags;
        }
        return wrapper.getFeatureFlags();
    }

    private PipelineBuildStep mapBuildStep(Run<?, ?> downstreamBuildRun) {
        if (downstreamBuildRun == null) {
            return null;
        }
        String classicUrl = downstreamBuildRun.getUrl();
        String pipelineViewUrl = downstreamBuildRun instanceof WorkflowRun
                ? classicUrl + PipelineConsoleViewAction.URL_NAME
                : classicUrl;
        return new PipelineBuildStep(classicUrl, pipelineViewUrl, downstreamBuildRun.getFullDisplayName());
    }

    // Strips ANSI colour-code escape sequences from step display names, including the reset ESC[m without parameters.
    private static final Pattern ANSI_COLOUR_CODES = Pattern.compile("\\e\\[(\\d+[;:]?)*m");

    static String cleanTextContent(String text) {
        return ANSI_COLOUR_CODES.matcher(text).replaceAll("").trim();
    }

    private PipelineStepList getAllSteps(
            PipelineStepBuilderApi builder,
            boolean runIsComplete,
            @CheckForNull Set<String> hideFromViewBlockStartIds,
            @CheckForNull Map<String, List<String>> enclosingIdsByNodeId) {
        Map<String, List<FlowNodeWrapper>> stepNodes = builder.getAllSteps();
        PipelineStepList allSteps = new PipelineStepList(new ArrayList<>(), runIsComplete, findFailedNodeId());
        for (Map.Entry<String, List<FlowNodeWrapper>> entry : stepNodes.entrySet()) {
            allSteps.addAll(
                    parseSteps(entry.getValue(), entry.getKey(), hideFromViewBlockStartIds, enclosingIdsByNodeId));
        }
        allSteps.sort();
        return allSteps;
    }

    /**
     * Finds the node whose error ended the run. Errors that were caught are never the cause, and
     * neither is one from a Declarative post condition when the run had already failed.
     */
    @CheckForNull
    private String findFailedNodeId() {
        FlowExecution execution = run.getExecution();
        if (execution == null || !execution.isComplete()) {
            return null;
        }
        Throwable cause = execution.getCauseOfFailure();
        if (cause == null) {
            return null;
        }
        FlowNode origin = ErrorAction.findOrigin(cause, execution);
        return origin == null ? null : origin.getId();
    }

    public PipelineStepList getSteps(String stageId) {
        PipelineStepList all = getAllSteps();
        List<PipelineStep> filtered =
                all.steps.stream().filter(s -> stageId.equals(s.stageId)).collect(Collectors.toList());
        PipelineStepList result = new PipelineStepList(filtered, all.runIsComplete);
        result.sort();
        return result;
    }

    /* Returns a PipelineStepList, sorted by stageId and Id. */
    public PipelineStepList getAllSteps() {
        return PipelineGraphViewCache.get().getAllSteps(run, this::computeAllSteps);
    }

    /** Uncached compute path; callers are responsible for any caching. */
    @Restricted(NoExternalUse.class)
    public PipelineStepList computeAllSteps() {
        boolean runIsComplete = !run.isBuilding();
        // Fast path: cache hit without locking.
        LiveGraphCacheKey currentKey = LiveGraphRegistry.get().cacheKey(run);
        if (currentKey != null) {
            PipelineStepList cached = LiveGraphRegistry.get().cachedAllSteps(run, currentKey);
            if (cached != null) {
                return cached;
            }
        }
        // Slow path: serialise concurrent rebuilds for this run — see computeTree for why.
        Object lock = LiveGraphRegistry.get().allStepsComputeLock(run);
        if (lock != null) {
            synchronized (lock) {
                LiveGraphCacheKey retryKey = LiveGraphRegistry.get().cacheKey(run);
                if (retryKey != null) {
                    PipelineStepList cached = LiveGraphRegistry.get().cachedAllSteps(run, retryKey);
                    if (cached != null) {
                        return cached;
                    }
                }
                // Read before the snapshot, so a pause that starts while computing makes the next read recompute
                Set<String> pausedNodeIds = LiveGraphRegistry.pausedNodeIds(run);
                LiveGraphSnapshot snapshot = LiveGraphRegistry.get().snapshot(run);
                if (snapshot != null) {
                    PipelineStepList computed = getAllSteps(
                            new PipelineNodeGraphAdapter(
                                    run, snapshot.nodes(), snapshot.enclosingIdsByNodeId(), snapshot.activeNodeIds()),
                            runIsComplete,
                            snapshot.hideFromViewBlockStartIds(),
                            snapshot.enclosingIdsByNodeId());
                    LiveGraphRegistry.get()
                            .cacheAllSteps(run, new LiveGraphCacheKey(snapshot.version(), pausedNodeIds), computed);
                    return computed;
                }
            }
        }
        FlowExecution execution = run.getExecution();
        if (execution == null && !run.isBuilding()) {
            PipelineStepList recovered = computeRecoveredSteps();
            if (recovered != null) {
                return recovered;
            }
        }
        boolean executionComplete = execution == null || execution.isComplete();
        return getAllSteps(
                CachedPipelineNodeGraphAdaptor.instance.getFor(run, executionComplete), runIsComplete, null, null);
    }

    /**
     * Rebuilds the step list of a force-killed run from the node files Jenkins left in the
     * build directory. Returns {@code null} when there is nothing to recover.
     */
    @CheckForNull
    private PipelineStepList computeRecoveredSteps() {
        RecoveredFlowExecution.RecoveredInput input = RecoveredFlowExecution.forRun(run);
        if (input == null) {
            return null;
        }
        PipelineNodeGraphAdapter adapter =
                new PipelineNodeGraphAdapter(run, input.nodes(), input.enclosingIdsByNodeId(), null);
        return getAllSteps(adapter, true, null, input.enclosingIdsByNodeId());
    }

    /**
     * Builds a {@link PipelineStepList} from a caller-supplied adapter. Doesn't touch the
     * live-state DTO cache — caller owns caching.
     */
    @Restricted(NoExternalUse.class)
    public PipelineStepList getAllStepsFrom(PipelineStepBuilderApi builder, boolean runIsComplete) {
        return getAllStepsFrom(builder, runIsComplete, null, null);
    }

    /**
     * Same as {@link #getAllStepsFrom(PipelineStepBuilderApi, boolean)} but with pre-computed
     * snapshot data so feature-flag resolution doesn't need to walk enclosing blocks per step.
     */
    @Restricted(NoExternalUse.class)
    public PipelineStepList getAllStepsFrom(
            PipelineStepBuilderApi builder,
            boolean runIsComplete,
            @CheckForNull Set<String> hideFromViewBlockStartIds,
            @CheckForNull Map<String, List<String>> enclosingIdsByNodeId) {
        return getAllSteps(builder, runIsComplete, hideFromViewBlockStartIds, enclosingIdsByNodeId);
    }
}
