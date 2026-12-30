import { getResourceBundle } from "../RestClient.tsx";
import {
  CompiledMessage,
  MessageContext,
  MessageFormat,
} from "./message-format.ts";

export type ResourceBundle = {
  [key: MessageKeyType]: string;
};

export class Messages {
  private readonly mapping: Record<MessageKeyType, CompiledMessage>;

  constructor(messages: ResourceBundle, locale: string) {
    const entries = Object.entries(messages);
    if (entries.length === 0) {
      this.mapping = {};
    } else {
      this.mapping = Object.fromEntries(
        entries.map(([key, value]) => [key, MessageFormat(value, locale)]),
      );
    }
  }

  private get(key: MessageKeyType): CompiledMessage {
    const message = this.mapping[key];
    if (message != null) {
      return message;
    }
    if (process.env.NODE_ENV !== "test") {
      console.debug(`Translation for ${key} not found, using fallback`);
    }
    return {
      format: (args?: MessageContext): string =>
        args === undefined ? "" : Object.values(args).join(" "),
    };
  }

  format(
    key: MessageKeyType,
    args: MessageContext | undefined = undefined,
  ): string {
    const message = this.get(key);
    return message.format(args);
  }
}

export enum ResourceBundleName {
  messages = "io.jenkins.plugins.pipelinegraphview.Messages",
}

export async function getMessages(
  locale: string,
  bundleNames: ResourceBundleName[],
): Promise<Messages> {
  const bundles = await Promise.all(
    bundleNames.map((name) => getResourceBundle(name).then((r) => r ?? {})),
  );

  const messages = bundles.reduce(
    (acc, bundle) => ({ ...acc, ...bundle }),
    DEFAULT_MESSAGES,
  );

  return new Messages(messages, locale);
}

export type MessageKeyType = LocalizedMessageKey | string;

export enum LocalizedMessageKey {
  startedAgo = "startedAgo",
  queued = "queued",
  noBuilds = "noBuilds",
  start = "node.start",
  end = "node.end",
  changesSummary = "changes.summary",
  settings = "settings",
  showNames = "settings.showStageName",
  showDuration = "settings.showStageDuration",
  expandFailedSteps = "settings.expandFailedSteps",
  topLevelStagesOnly = "settings.topLevelStagesOnly",
  showStages = "stages.show",
  hideStages = "stages.hide",
  noStages = "stages.none",
  noStagesYet = "stages.noneYet",
  consoleNewTab = "console.newTab",
  consoleCopy = "console.copy",
  consoleCopied = "console.copied",
  consoleCopyFailed = "console.copyFailed",
  tailLogsResume = "tailLogs.resume",
  tailLogsPause = "tailLogs.pause",
  expandNestedStages = "collapse.expandNested",
  collapseNestedStages = "collapse.collapseNested",
  expandAllStages = "collapse.expandAll",
  collapseAllStages = "collapse.collapseAll",
  consoleSectionLines = "console.section.lines",
  consoleSectionUntitled = "console.section.untitled",
  inputAlreadySubmitted = "input.alreadySubmitted",
  inputSubmitFailed = "input.submitFailed",
  inputFormFailed = "input.formFailed",
  inputApprovers = "input.approvers",
  stageDurationsStage = "stageDurations.stage",
  stageDurationsTotal = "stageDurations.total",
  stageDurationsMedian = "stageDurations.median",
  stageDurationsTrend = "stageDurations.trend",
  stageDurationsNotRun = "stageDurations.notRun",
  stageDurationsComparedWith = "stageDurations.comparedWith",
  stageDurationsLegendSlower = "stageDurations.legend.slower",
  stageDurationsLegendMuchSlower = "stageDurations.legend.muchSlower",
  stageDurationsLegendFaster = "stageDurations.legend.faster",
  stageDurationsChangedStages = "stageDurations.changedStages",
  stageDurationsSlowerSince = "stageDurations.slowerSince",
  stageDurationsFasterSince = "stageDurations.fasterSince",
  stageDurationsStep = "stageDurations.step",
  stageDurationsNoChanges = "stageDurations.noChanges",
  stageDurationsNeedMoreBuilds = "stageDurations.needMoreBuilds",
  stageDurationsComparedWithBefore = "stageDurations.comparedWithBefore",
  stageDurationsNotCounted = "stageDurations.notCounted",
  stageDurationsFilter = "stageDurations.filter",
  stageDurationsShowing = "stageDurations.showing",
  stageDurationsNoStages = "stageDurations.noStages",
  stageDurationsSlower = "stageDurations.slower",
  stageDurationsFaster = "stageDurations.faster",
  stageDurationsSinceBuild = "stageDurations.sinceBuild",
  stageDurationsMore = "stageDurations.more",
  stageDurationsChangedOnly = "stageDurations.changedOnly",
  stageDurationsNoMatch = "stageDurations.noMatch",
  stageDurationsShowBuilds = "stageDurations.showBuilds",
  stageDurationsBuildCount = "stageDurations.buildCount",
  stageDurationsCompare = "stageDurations.compare",
  stageDurationsExitCompare = "stageDurations.exitCompare",
  stageDurationsAddBuild = "stageDurations.addBuild",
  stageDurationsRemoveBuild = "stageDurations.removeBuild",
  stageDurationsFull = "stageDurations.full",
  stageDurationsSearchBuilds = "stageDurations.searchBuilds",
  stageDurationsNoBuildsMatch = "stageDurations.noBuildsMatch",
  stageDurationsOlderBuilds = "stageDurations.olderBuilds",
  stageDurationsNewerBuilds = "stageDurations.newerBuilds",
  stageDurationsLoadFailed = "stageDurations.loadFailed",
  filter = "filter",
  filterReset = "filter.reset",
  statusInProgress = "status.inProgress",
  statusSuccess = "status.success",
  statusFailure = "status.failure",
  statusUnstable = "status.unstable",
  statusAborted = "status.aborted",
  statusSkipped = "status.skipped",
  statusPaused = "status.paused",
  statusRunning = "status.running",
  statusNotBuilt = "status.notBuilt",
  statusQueued = "status.queued",
}

const DEFAULT_MESSAGES: ResourceBundle = {
  [LocalizedMessageKey.startedAgo]: "Started {0} ago",
  [LocalizedMessageKey.queued]: "Queued {0}",
  [LocalizedMessageKey.noBuilds]: "No builds",
  [LocalizedMessageKey.start]: "Start",
  [LocalizedMessageKey.end]: "End",
  [LocalizedMessageKey.changesSummary]: "{0} {0,choice,1#change|1<changes}",
  [LocalizedMessageKey.settings]: "Settings",
  [LocalizedMessageKey.showNames]: "Show stage names",
  [LocalizedMessageKey.showDuration]: "Show stage duration",
  [LocalizedMessageKey.expandFailedSteps]: "Expand failed steps",
  [LocalizedMessageKey.topLevelStagesOnly]: "Show top-level stages only",
  [LocalizedMessageKey.showStages]: "Show stages",
  [LocalizedMessageKey.hideStages]: "Hide stages",
  [LocalizedMessageKey.noStages]: "No stages",
  [LocalizedMessageKey.noStagesYet]: "No stages yet",
  [LocalizedMessageKey.consoleNewTab]: "View step as plain text",
  [LocalizedMessageKey.consoleCopy]: "Copy step output",
  [LocalizedMessageKey.consoleCopied]: "Copied step output to the clipboard",
  [LocalizedMessageKey.consoleCopyFailed]: "Could not copy step output",
  [LocalizedMessageKey.tailLogsResume]: "Resume tailing logs",
  [LocalizedMessageKey.tailLogsPause]: "Pause tailing logs",
  [LocalizedMessageKey.expandNestedStages]: "Expand nested stages",
  [LocalizedMessageKey.collapseNestedStages]: "Collapse nested stages",
  [LocalizedMessageKey.expandAllStages]: "Expand all stages",
  [LocalizedMessageKey.collapseAllStages]: "Collapse all stages",
  [LocalizedMessageKey.consoleSectionLines]:
    "{0} {0,choice,0#lines|1#line|1<lines}",
  [LocalizedMessageKey.consoleSectionUntitled]: "Section",
  [LocalizedMessageKey.inputAlreadySubmitted]:
    "This input has already been submitted",
  [LocalizedMessageKey.inputSubmitFailed]: "Submitting the input failed: {0}",
  [LocalizedMessageKey.inputFormFailed]: "Loading the input form failed: {0}",
  [LocalizedMessageKey.inputApprovers]: "Waiting for approval from {0}",
  [LocalizedMessageKey.stageDurationsStage]: "Stage",
  [LocalizedMessageKey.stageDurationsTotal]: "Build total",
  [LocalizedMessageKey.stageDurationsMedian]: "Median",
  [LocalizedMessageKey.stageDurationsTrend]: "Trend",
  [LocalizedMessageKey.stageDurationsNotRun]: "Not run in this build",
  [LocalizedMessageKey.stageDurationsComparedWith]: "{0}, usually {1} ({2})",
  [LocalizedMessageKey.stageDurationsLegendSlower]: "Slower than usual",
  [LocalizedMessageKey.stageDurationsLegendMuchSlower]: "Twice as long or more",
  [LocalizedMessageKey.stageDurationsLegendFaster]: "Faster than usual",
  [LocalizedMessageKey.stageDurationsChangedStages]: "Stages that changed",
  [LocalizedMessageKey.stageDurationsSlowerSince]: "Slower since {0}",
  [LocalizedMessageKey.stageDurationsFasterSince]: "Faster since {0}",
  [LocalizedMessageKey.stageDurationsStep]: "{0} → {1} ({2})",
  [LocalizedMessageKey.stageDurationsNoChanges]:
    "No stage got noticeably slower or faster",
  [LocalizedMessageKey.stageDurationsNeedMoreBuilds]:
    "Slower stages are pointed out once there are {0} builds to compare",
  [LocalizedMessageKey.stageDurationsComparedWithBefore]:
    "{0}, {1} before {3} ({2})",
  [LocalizedMessageKey.stageDurationsNotCounted]:
    "Not counted towards the median, as the build did not succeed",
  [LocalizedMessageKey.stageDurationsFilter]: "Filter stages",
  [LocalizedMessageKey.stageDurationsShowing]: "Showing {0} of {1} stages",
  [LocalizedMessageKey.stageDurationsNoStages]: "These builds have no stages",
  [LocalizedMessageKey.stageDurationsSlower]: "slower",
  [LocalizedMessageKey.stageDurationsFaster]: "faster",
  [LocalizedMessageKey.stageDurationsSinceBuild]: "since {0}",
  [LocalizedMessageKey.stageDurationsMore]: "{0} more",
  [LocalizedMessageKey.stageDurationsChangedOnly]: "Changed only",
  [LocalizedMessageKey.stageDurationsNoMatch]: "No stages match",
  [LocalizedMessageKey.stageDurationsShowBuilds]: "Builds to show",
  [LocalizedMessageKey.stageDurationsBuildCount]: "{0} builds",
  [LocalizedMessageKey.stageDurationsCompare]: "Compare builds",
  [LocalizedMessageKey.stageDurationsExitCompare]: "Exit comparison",
  [LocalizedMessageKey.stageDurationsAddBuild]: "Find a build",
  [LocalizedMessageKey.stageDurationsRemoveBuild]: "Remove build #{0}",
  [LocalizedMessageKey.stageDurationsFull]: "50 builds selected",
  [LocalizedMessageKey.stageDurationsSearchBuilds]: "Search builds",
  [LocalizedMessageKey.stageDurationsNoBuildsMatch]: "No builds match",
  [LocalizedMessageKey.stageDurationsOlderBuilds]: "Older builds",
  [LocalizedMessageKey.stageDurationsNewerBuilds]: "Newer builds",
  [LocalizedMessageKey.stageDurationsLoadFailed]: "Could not load the builds",
  [LocalizedMessageKey.filter]: "Filter",
  [LocalizedMessageKey.filterReset]: "Reset",
  [LocalizedMessageKey.statusInProgress]: "In progress",
  [LocalizedMessageKey.statusSuccess]: "Success",
  [LocalizedMessageKey.statusFailure]: "Failed",
  [LocalizedMessageKey.statusUnstable]: "Unstable",
  [LocalizedMessageKey.statusAborted]: "Aborted",
  [LocalizedMessageKey.statusSkipped]: "Skipped",
  [LocalizedMessageKey.statusPaused]: "Waiting for input",
  [LocalizedMessageKey.statusRunning]: "Running",
  [LocalizedMessageKey.statusNotBuilt]: "Not built",
  [LocalizedMessageKey.statusQueued]: "Waiting for an agent",
};

export function defaultMessages(locale: string): Messages {
  return new Messages(DEFAULT_MESSAGES, locale);
}
