package io.jenkins.plugins.pipelinegraphview;

import edu.umd.cs.findbugs.annotations.CheckForNull;
import edu.umd.cs.findbugs.annotations.NonNull;
import hudson.Extension;
import hudson.model.User;
import hudson.model.UserProperty;
import hudson.model.UserPropertyDescriptor;
import hudson.model.userproperty.UserPropertyCategory;
import org.jenkinsci.Symbol;
import org.kohsuke.stapler.DataBoundConstructor;
import org.kohsuke.stapler.DataBoundSetter;

/**
 * Per-user defaults for the pipeline graph view, shown on the user's Appearance page.
 * When a user has not saved these yet, the global {@link PipelineGraphViewConfiguration} defaults apply.
 */
public class PipelineGraphViewUserProperty extends UserProperty {

    private boolean showStageNames;
    private boolean showStageDurations;
    private boolean topLevelStagesOnly;
    private boolean pinStageHistory;

    public boolean isPinStageHistory() {
        return pinStageHistory;
    }

    @DataBoundSetter
    public void setPinStageHistory(boolean pinStageHistory) {
        this.pinStageHistory = pinStageHistory;
    }

    public static boolean pinStageHistoryForCurrentUser() {
        PipelineGraphViewUserProperty property = forCurrentUser();
        return property != null && property.isPinStageHistory();
    }

    @DataBoundConstructor
    public PipelineGraphViewUserProperty() {}

    public boolean isShowStageNames() {
        return showStageNames;
    }

    @DataBoundSetter
    public void setShowStageNames(boolean showStageNames) {
        this.showStageNames = showStageNames;
    }

    public boolean isShowStageDurations() {
        return showStageDurations;
    }

    @DataBoundSetter
    public void setShowStageDurations(boolean showStageDurations) {
        this.showStageDurations = showStageDurations;
    }

    public boolean isTopLevelStagesOnly() {
        return topLevelStagesOnly;
    }

    @DataBoundSetter
    public void setTopLevelStagesOnly(boolean topLevelStagesOnly) {
        this.topLevelStagesOnly = topLevelStagesOnly;
    }

    @CheckForNull
    private static PipelineGraphViewUserProperty forCurrentUser() {
        User user = User.current();
        return user == null ? null : user.getProperty(PipelineGraphViewUserProperty.class);
    }

    /** Whether stage names are shown by default for the current user, falling back to the global setting. */
    public static boolean showStageNamesForCurrentUser() {
        PipelineGraphViewUserProperty property = forCurrentUser();
        return property != null
                ? property.isShowStageNames()
                : PipelineGraphViewConfiguration.get().isShowStageNames();
    }

    /** Whether stage durations are shown by default for the current user, falling back to the global setting. */
    public static boolean showStageDurationsForCurrentUser() {
        PipelineGraphViewUserProperty property = forCurrentUser();
        return property != null
                ? property.isShowStageDurations()
                : PipelineGraphViewConfiguration.get().isShowStageDurations();
    }

    /** Whether only top-level stages are shown by default for the current user, falling back to the global setting. */
    public static boolean topLevelStagesOnlyForCurrentUser() {
        PipelineGraphViewUserProperty property = forCurrentUser();
        return property != null
                ? property.isTopLevelStagesOnly()
                : PipelineGraphViewConfiguration.get().isTopLevelStagesOnly();
    }

    @Extension
    @Symbol("pipelineGraphView")
    public static class DescriptorImpl extends UserPropertyDescriptor {

        @NonNull
        @Override
        public String getDisplayName() {
            return Messages.userProperty_displayName();
        }

        /** Users follow the global defaults until they save their own preferences. */
        @Override
        public UserProperty newInstance(User user) {
            return null;
        }

        @NonNull
        @Override
        public UserPropertyCategory getUserPropertyCategory() {
            return UserPropertyCategory.get(UserPropertyCategory.Appearance.class);
        }

        @SuppressWarnings("unused") // used by config.jelly
        public PipelineGraphViewConfiguration getGlobalConfiguration() {
            return PipelineGraphViewConfiguration.get();
        }

        @SuppressWarnings("unused") // used by components/user-preferences.jelly
        public boolean isShowStageNamesForCurrentUser() {
            return showStageNamesForCurrentUser();
        }

        @SuppressWarnings("unused") // used by components/user-preferences.jelly
        public boolean isShowStageDurationsForCurrentUser() {
            return showStageDurationsForCurrentUser();
        }

        @SuppressWarnings("unused") // used by components/user-preferences.jelly
        public boolean isTopLevelStagesOnlyForCurrentUser() {
            return topLevelStagesOnlyForCurrentUser();
        }
    }
}
