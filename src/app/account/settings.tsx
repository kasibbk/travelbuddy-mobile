import { useEffect, useState } from "react";
import { ArrowLeft, Check, LogOut, ShieldCheck, UserRoundX, UserRoundMinus } from "lucide-react-native";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "../../components/app-text";
import { useAuth } from "../../components/auth-provider";
import { useAppRouter } from "../../lib/navigation";
import { Avatar } from "../../components/avatar";
import { useAppFont } from "../../components/font-provider";
import { colors } from "../../components/theme";
import { BlockedUserData, getImagePublicUrl, loadBlockedUsers, unblockUser } from "../../lib/app-data";
import { getAuthRedirectUrl } from "../../lib/auth-links";
import { FONT_OPTIONS, TEXT_SCALES, type FontKey } from "../../lib/fonts";
import { haptic } from "../../lib/haptics";
import { reloadAppAsync } from "expo";
import { activePalette, PALETTE_OPTIONS, paletteSwatches, savePalette, type PaletteKey } from "../../components/theme";
import { clearStore } from "../../lib/local-store";
import { supabase } from "../../lib/supabase";
import { disableLiveLocationSharing, stopLiveLocationTracking } from "../../services/location/live-tracking";

type LifecycleAction = "deactivate" | "delete";

export default function AccountSettingsScreen() {
  const router = useAppRouter();
  const { userId, userEmail, signOut } = useAuth();
  const { fontKey, setFontKey, textScale, setTextScale } = useAppFont();
  const [action, setAction] = useState<LifecycleAction | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [blocked, setBlocked] = useState<BlockedUserData[]>([]);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadBlockedUsers().then((rows) => { if (active) setBlocked(rows); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  function choosePalette(next: PaletteKey) {
    if (next === activePalette) return;
    haptic.selection();
    savePalette(next);
    // Screen styles are built once at startup, so the app restarts to pick up the new colours.
    void reloadAppAsync("Colour palette changed").catch(() => setNotice("Close and reopen the app to apply the new palette."));
  }

  function chooseFont(next: FontKey) {
    if (next !== fontKey) { haptic.selection(); void setFontKey(next); }
  }

  async function handleUnblock(userId: string) {
    setUnblockingId(userId);
    try {
      await unblockUser(userId);
      setBlocked((current) => current.filter((user) => user.id !== userId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not unblock this user.");
    } finally {
      setUnblockingId(null);
    }
  }
  const [resetBusy, setResetBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function sendPasswordReset() {
    if (!userEmail || resetBusy) return;
    setResetBusy(true);
    setError("");
    setNotice("");
    try {
      const redirectTo = getAuthRedirectUrl("/reset-password");
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(userEmail, redirectTo ? { redirectTo } : undefined);
      if (resetError) throw resetError;
      setNotice("If this email has an account, a password reset link has been sent.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send a password reset link.");
    } finally {
      setResetBusy(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError("");
    try {
      const result = await signOut();
      if (result.error) throw new Error(result.error);
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    } finally {
      setSigningOut(false);
    }
  }

  function openAction(nextAction: LifecycleAction) {
    setAction(nextAction);
    setPassword("");
    setConfirmation("");
    setError("");
  }

  function closeAction() {
    if (busy) return;
    setAction(null);
    setPassword("");
    setConfirmation("");
    setError("");
  }

  async function confirmAction() {
    if (!userId || !userEmail || !action || busy) return;
    if (password.length < 6) {
      setError("Enter your current password to confirm this change.");
      return;
    }
    const expectedConfirmation = action === "delete" ? "DELETE" : "PAUSE";
    if (confirmation !== expectedConfirmation) {
      setError(`Type ${expectedConfirmation} to confirm.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { error: reauthError } = await supabase.auth.signInWithPassword({ email: userEmail, password });
      if (reauthError) throw new Error("That password is incorrect. Try again.");
      await disableLiveLocationSharing(userId);
      await stopLiveLocationTracking(userId);

      if (action === "deactivate") {
        const { error: deactivateError } = await supabase.rpc("deactivate_account");
        if (deactivateError) throw deactivateError;
      } else {
        const { data, error: deleteError } = await supabase.functions.invoke("account-lifecycle", { body: { action: "delete" } });
        if (deleteError) throw new Error(deleteError.message);
        if (data && typeof data.error === "string") throw new Error(data.error);
      }

      setAction(null);
      const { error: signOutError } = await supabase.auth.signOut({ scope: action === "deactivate" ? "global" : "local" });
      if (signOutError) {
        const { error: localSignOutError } = await supabase.auth.signOut({ scope: "local" });
        await clearStore();
        if (localSignOutError) throw new Error("The account action completed, but this device could not clear its session. Close the app and sign in again.");
      }
      await clearStore();
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not ${action} your account.`);
    } finally {
      setBusy(false);
    }
  }

  const isDelete = action === "delete";
  return <View style={styles.screen}>
    <View style={styles.topbar}><Pressable accessibilityLabel="Back to profile" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.ink} size={19} /></Pressable><Text style={styles.topbarTitle}>Account &amp; sign-in</Text></View>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>YOUR ACCOUNT</Text>
      <Text style={styles.title}>Your TravelBuddy account</Text>
      <Text style={styles.subtitle}>Manage sign-in, account access, and personal data.</Text>
      <View style={styles.accountCard}>
        <View style={styles.cardHeader}><View><Text style={styles.fieldLabel}>SIGNED IN WITH</Text><Text style={styles.email}>{userEmail ?? "No email on this session"}</Text></View><ShieldCheck color={colors.leaf} size={20} /></View>
        <View style={styles.divider} />
        <View style={styles.settingRow}><View style={styles.settingCopy}><Text style={styles.settingTitle}>Password</Text><Text style={styles.settingDetail}>Send a secure password-reset link to your email.</Text></View><Pressable accessibilityRole="button" disabled={resetBusy || !userEmail} onPress={() => void sendPasswordReset()} style={styles.smallButton}>{resetBusy ? <ActivityIndicator size="small" color={colors.forest} /> : <Text style={styles.smallButtonText}>Reset</Text>}</Pressable></View>
        {!!notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
        {!!error && !action && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      </View>

      <Text style={styles.sectionTitle}>Appearance</Text>
      <View style={styles.actionCard}>
        <Text style={styles.settingTitle}>Font</Text>
        <Text style={styles.settingDetail}>Choose the font used across the app. This is saved on this device.</Text>
        <View style={styles.fontList}>
          {FONT_OPTIONS.map((option) => {
            const selected = fontKey === option.key;
            return <Pressable key={option.key} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => chooseFont(option.key)} style={[styles.fontRow, selected && styles.fontRowActive]}>
              <View style={styles.settingCopy}>
                <Text fontKey={option.key} style={styles.fontSample}>The long way around</Text>
                <Text fontKey={option.key} style={styles.fontName}>{option.label}</Text>
              </View>
              {selected && <Check color={colors.forest} size={18} />}
            </Pressable>;
          })}
        </View>
      </View>

      <View style={styles.actionCard}>
        <Text style={styles.settingTitle}>Colour palette</Text>
        <Text style={styles.settingDetail}>The app restarts to apply a new palette.</Text>
        <View style={styles.paletteGrid}>
          {PALETTE_OPTIONS.map((option) => {
            const selected = activePalette === option.key;
            const swatch = paletteSwatches(option.key);
            return <Pressable key={option.key} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`${option.label} palette`} onPress={() => choosePalette(option.key)} style={({ pressed }) => [styles.paletteTile, { backgroundColor: swatch.tint }, selected && { borderColor: swatch.main }, pressed && styles.pressedTile]}>
              <View style={styles.paletteDots}>
                <View style={[styles.paletteMain, { backgroundColor: swatch.main }]}>{selected && <Check color="#FFFFFF" size={18} strokeWidth={3} />}</View>
                <View style={[styles.paletteSmall, { backgroundColor: swatch.accent }]} />
                <View style={[styles.paletteSmall, { backgroundColor: swatch.light }]} />
              </View>
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.paletteLabel}>{option.label}</Text>
            </Pressable>;
          })}
        </View>
      </View>

      <View style={styles.actionCard}>
        <Text style={styles.settingTitle}>Text size</Text>
        <Text style={styles.settingDetail}>Adjusts text across the app. Your phone’s own Text Size setting is applied on top of this.</Text>
        <View style={styles.scaleRow}>
          {TEXT_SCALES.map((option) => {
            const selected = textScale === option.key;
            return <Pressable key={option.key} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => { if (!selected) { haptic.selection(); void setTextScale(option.key); } }} style={[styles.scaleOption, selected && styles.scaleOptionActive]}>
              <Text style={[styles.scaleLabel, selected && styles.scaleLabelActive]}>{option.label}</Text>
            </Pressable>;
          })}
        </View>
      </View>

      {__DEV__ && <>
        <Text style={styles.sectionTitle}>Developer</Text>
        <Pressable accessibilityRole="button" onPress={() => { haptic.light(); router.push("/debug/gallery"); }} style={styles.actionCard}>
          <Text style={styles.settingTitle}>Screen gallery</Text>
          <Text style={styles.settingDetail}>Every screen in each state (with data, empty, loading, error, long text), plus buttons, chips and vibrations. Only shown in development builds.</Text>
        </Pressable>
      </>}

      <Text style={styles.sectionTitle}>Blocked users</Text>
      <View style={styles.actionCard}>
        {blocked.length === 0 ? <Text style={styles.settingDetail}>You haven’t blocked anyone. Blocked users cannot find you in search or add you to rides or custom groups. They can still see you in shared rides and groups; their direct messages, friend requests and join requests aren’t delivered to you.</Text> : blocked.map((user) => (
          <View key={user.id} style={styles.settingRow}><Avatar initials={user.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", user.avatarPath)} size={36} /><View style={styles.settingCopy}><Text style={styles.settingTitle}>{user.name}</Text></View><Pressable accessibilityRole="button" disabled={unblockingId === user.id} onPress={() => void handleUnblock(user.id)} style={styles.smallButton}>{unblockingId === user.id ? <ActivityIndicator size="small" color={colors.forest} /> : <Text style={styles.smallButtonText}>Unblock</Text>}</Pressable></View>
        ))}
      </View>

      <Text style={styles.sectionTitle}>Account lifecycle</Text>
      <View style={styles.actionCard}>
        <View style={styles.actionHeader}><UserRoundMinus color={colors.leaf} size={17} /><Text style={styles.settingTitle}>Deactivate account</Text></View>
        <Text style={styles.settingDetail}>Pause your account, hide it from discovery, and show “Inactive user” on public references. Sign in later to reactivate.</Text>
        <Pressable accessibilityRole="button" onPress={() => openAction("deactivate")} style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Deactivate account</Text></Pressable>
      </View>
      <View style={styles.actionCard}>
        <View style={styles.actionHeader}><UserRoundX color={colors.danger} size={17} /><Text style={styles.settingTitle}>Delete account</Text></View>
        <Text style={styles.settingDetail}>Permanently remove your sign-in and personal profile data. Rides and chat history remain with your identity anonymized as “Inactive user”.</Text>
        <Pressable accessibilityRole="button" onPress={() => openAction("delete")} style={styles.deleteAction}><Text style={styles.deleteActionText}>Delete account</Text></Pressable>
      </View>
      <Pressable accessibilityRole="button" disabled={signingOut} onPress={() => void handleSignOut()} style={styles.signOut}>{signingOut ? <ActivityIndicator size="small" color={colors.danger} /> : <LogOut color={colors.danger} size={16} />}<Text style={styles.signOutText}>{signingOut ? "Signing out…" : "Sign out"}</Text></Pressable>
    </ScrollView>

    <Modal visible={action !== null} transparent animationType="fade" onRequestClose={closeAction}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>{isDelete ? "Delete your account?" : "Deactivate your account?"}</Text>
          <Text style={styles.modalCopy}>{isDelete
            ? "This permanently removes your login and personal profile details. Your existing rides and conversations will remain visible as “Inactive user”. This cannot be undone."
            : "Your profile will be hidden from discovery and public references will show “Inactive user”. You can reactivate by signing in again."}</Text>
          <Text style={styles.modalLabel}>CURRENT PASSWORD</Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" placeholder="Enter your password" placeholderTextColor={colors.subtle} style={styles.modalInput} />
          <Text style={styles.modalLabel}>TYPE {isDelete ? "DELETE" : "PAUSE"} TO CONFIRM</Text>
          <TextInput value={confirmation} onChangeText={setConfirmation} autoCapitalize="characters" autoCorrect={false} placeholder={isDelete ? "DELETE" : "PAUSE"} placeholderTextColor={colors.subtle} style={styles.modalInput} />
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.modalActions}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={closeAction} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void confirmAction()} style={[styles.confirmButton, isDelete && styles.confirmDelete]}>{busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.confirmText}>{isDelete ? "Delete permanently" : "Deactivate"}</Text>}</Pressable>
          </View>
        </View>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  topbar: { height: 54, paddingHorizontal: 17, flexDirection: "row", alignItems: "center", gap: 11 },
  back: { width: 28, height: 38, alignItems: "flex-start", justifyContent: "center" },
  topbarTitle: { color: colors.ink, fontSize: 12, fontWeight: "700" },
  content: { flexGrow: 1, paddingHorizontal: 19, paddingTop: 24, paddingBottom: 26 },
  eyebrow: { color: colors.leaf, fontSize: 8, fontWeight: "800", letterSpacing: 0.7 },
  title: { marginTop: 7, color: colors.ink, fontFamily: "Georgia", fontSize: 27, fontWeight: "500" },
  subtitle: { maxWidth: 300, marginTop: 6, color: colors.muted, fontSize: 10, lineHeight: 15 },
  accountCard: { marginTop: 20, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 20, backgroundColor: colors.surface },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  fieldLabel: { color: colors.muted, fontSize: 7, fontWeight: "800", letterSpacing: 0.7 },
  email: { marginTop: 5, color: colors.ink, fontSize: 10, fontWeight: "700" },
  divider: { height: 1, marginTop: 13, backgroundColor: colors.line },
  settingRow: { minHeight: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  settingCopy: { flex: 1 },
  settingTitle: { color: colors.ink, fontSize: 9, fontWeight: "700" },
  settingDetail: { marginTop: 4, color: colors.muted, fontSize: 8, lineHeight: 13 },
  fontList: { marginTop: 10, gap: 8 },
  paletteGrid: { marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 10 },
  paletteTile: { width: "31%", flexGrow: 1, minHeight: 92, paddingVertical: 12, alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 20, borderWidth: 2, borderColor: "transparent" },
  pressedTile: { opacity: 0.75 },
  paletteDots: { flexDirection: "row", alignItems: "center", gap: 4 },
  paletteMain: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  paletteSmall: { width: 16, height: 16, borderRadius: 8 },
  paletteLabel: { color: colors.ink, fontSize: 10, fontWeight: "700" },
  swatches: { flexDirection: "row", gap: 4 },
  swatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: "rgba(0,0,0,0.06)" },
  paletteName: { flex: 1, marginTop: 0, color: colors.ink, fontSize: 12 },
  scaleRow: { marginTop: 12, padding: 4, flexDirection: "row", gap: 4, borderRadius: 20, backgroundColor: colors.paleGreen },
  scaleOption: { flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center", borderRadius: 16 },
  scaleOptionActive: { backgroundColor: colors.surface, shadowColor: "#14302A", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  scaleLabel: { color: colors.muted, fontSize: 10, fontWeight: "600" },
  scaleLabelActive: { color: colors.forest, fontWeight: "700" },
  fontRow: { minHeight: 62, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.surface },
  fontRowActive: { borderColor: colors.forest, backgroundColor: colors.paleGreen },
  fontSample: { color: colors.ink, fontFamily: "Georgia", fontSize: 20 },
  fontName: { marginTop: 3, color: colors.muted, fontSize: 10, fontWeight: "600" },
  smallButton: { minWidth: 54, minHeight: 31, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.paleGreen },
  smallButtonText: { color: colors.forest, fontSize: 8, fontWeight: "800" },
  sectionTitle: { marginTop: 22, marginBottom: 9, color: colors.ink, fontSize: 11, fontWeight: "800" },
  actionCard: { marginBottom: 9, padding: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface },
  actionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  secondaryAction: { minHeight: 35, marginTop: 11, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 14 },
  secondaryActionText: { color: colors.forest, fontSize: 8, fontWeight: "800" },
  deleteAction: { minHeight: 35, marginTop: 11, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "#FBF0EC" },
  deleteActionText: { color: colors.danger, fontSize: 8, fontWeight: "800" },
  notice: { marginTop: 6, color: colors.forest, fontSize: 8, lineHeight: 13 },
  error: { color: colors.danger, fontSize: 8, lineHeight: 13 },
  signOut: { minHeight: 44, marginTop: 9, paddingHorizontal: 12, borderWidth: 1, borderColor: "#EADFD8", borderRadius: 16, backgroundColor: "#FBF7F4", flexDirection: "row", alignItems: "center", gap: 8 },
  signOutText: { color: colors.danger, fontSize: 10, fontWeight: "700" },
  modalBackdrop: { flex: 1, justifyContent: "center", padding: 20, backgroundColor: "rgba(18, 29, 24, 0.48)" },
  modalCard: { gap: 10, padding: 17, borderRadius: 20, backgroundColor: colors.surface },
  modalTitle: { color: colors.ink, fontFamily: "Georgia", fontSize: 21 },
  modalCopy: { color: colors.muted, fontSize: 9, lineHeight: 14 },
  modalLabel: { marginTop: 3, color: colors.muted, fontSize: 7, fontWeight: "800", letterSpacing: 0.6 },
  modalInput: { minHeight: 39, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.paper, color: colors.ink, fontSize: 10 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 4 },
  cancelButton: { minHeight: 38, minWidth: 75, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.track },
  cancelText: { color: colors.ink, fontSize: 8, fontWeight: "700" },
  confirmButton: { minHeight: 38, minWidth: 100, alignItems: "center", justifyContent: "center", paddingHorizontal: 9, borderRadius: 14, backgroundColor: colors.forest },
  confirmDelete: { backgroundColor: colors.danger },
  confirmText: { color: colors.surface, fontSize: 8, fontWeight: "800" },
});