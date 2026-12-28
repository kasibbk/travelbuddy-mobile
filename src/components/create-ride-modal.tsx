import { type ComponentRef, useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "./app-text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bike, CalendarDays, Car, Check, ImagePlus, MapPin, ShieldCheck, Users, X } from "lucide-react-native";
import { DateTimeField } from "./date-time-field";
import { useAuth } from "./auth-provider";
import { createRide, FriendData, getImagePublicUrl, ImageUploadAsset, loadFriendRequests, RideCardData, RideVehicleType, updateRideDetails, uploadRideBannerImage } from "../lib/app-data";
import { Avatar } from "./avatar";
import { beginRideLocationSelection } from "../services/location/picker";
import type { AppCoords } from "../services/location/types";
import { colors } from "./theme";

type CreateRideModalProps = { visible: boolean; onClose: () => void; onOpen?: () => void; onCreated: (ride: RideCardData) => void; ride?: RideCardData; onUpdated?: (ride: RideCardData) => void };

function getErrorMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === "object" && cause !== null && "message" in cause && typeof cause.message === "string") {
    const details = "details" in cause && typeof cause.details === "string" ? cause.details : "";
    const hint = "hint" in cause && typeof cause.hint === "string" ? cause.hint : "";
    return [cause.message, details, hint].filter(Boolean).join(" ");
  }
  return fallback;
}

export function CreateRideModal({ visible, onClose, onOpen, onCreated, ride: rideToEdit, onUpdated }: CreateRideModalProps) {
  const router = useRouter();
  const { userId } = useAuth();
  const insets = useSafeAreaInsets();
  const rideToEditRef = useRef(rideToEdit);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [start, setStart] = useState("");
  const [destination, setDestination] = useState("");
  const [startCoords, setStartCoords] = useState<AppCoords | undefined>();
  const [destinationCoords, setDestinationCoords] = useState<AppCoords | undefined>();
  const [startsAt, setStartsAt] = useState<Date | null>(null);
  const [capacity, setCapacity] = useState("6");
  const [vehicleTypes, setVehicleTypes] = useState<RideVehicleType[]>(["two_wheeler", "four_wheeler"]);
  const [bannerAsset, setBannerAsset] = useState<ImageUploadAsset | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [adminPickerOpen, setAdminPickerOpen] = useState(false);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friends, setFriends] = useState<FriendData[]>([]);
  const [selectedAdminIds, setSelectedAdminIds] = useState<string[]>([]);
  const [adminPickerError, setAdminPickerError] = useState("");
  const formRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const focusedFieldY = useRef<number | null>(null);
  const keyboardVisible = useRef(false);
  const resumeAfterLocationPicker = useRef(false);

  useEffect(() => {
    rideToEditRef.current = rideToEdit;
  }, [rideToEdit]);

  useEffect(() => {
    if (!visible) return;
    const showSubscription = Keyboard.addListener("keyboardDidShow", () => {
      keyboardVisible.current = true;
      if (focusedFieldY.current !== null) {
        formRef.current?.scrollTo({ y: Math.max(0, focusedFieldY.current - 16), animated: true });
      }
    });
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
      keyboardVisible.current = false;
    });
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [visible]);

  function focusField(y: number) {
    focusedFieldY.current = y;
    if (keyboardVisible.current) formRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
  }

  function chooseLocation(field: "start" | "destination") {
    resumeAfterLocationPicker.current = true;
    beginRideLocationSelection((label, coords) => {
      if (field === "start") {
        setStart(label);
        setStartCoords(coords);
      } else {
        setDestination(label);
        setDestinationCoords(coords);
      }
      onOpen?.();
    }, () => onOpen?.());
    onClose();
    router.push({ pathname: "/location-picker", params: { field } });
  }

  useEffect(() => {
    if (!visible) return;
    if (resumeAfterLocationPicker.current) {
      resumeAfterLocationPicker.current = false;
      setError("");
      return;
    }
    const rideAtOpen = rideToEditRef.current;
    if (rideAtOpen) {
      const [startLabel = "", destinationLabel = ""] = rideAtOpen.route.split(" → ");
      setTitle(rideAtOpen.title);
      setDescription(rideAtOpen.description);
      setStart(startLabel);
      setDestination(destinationLabel);
      setStartCoords(rideAtOpen.startCoords ?? undefined);
      setDestinationCoords(rideAtOpen.destinationCoords ?? undefined);
      setStartsAt(new Date(rideAtOpen.startsAt));
      setCapacity(String(rideAtOpen.capacity));
      setVehicleTypes(rideAtOpen.allowedVehicleTypes);
    } else {
      setTitle("");
      setDescription("");
      setStart("");
      setDestination("");
      setStartCoords(undefined);
      setDestinationCoords(undefined);
      setStartsAt(null);
      setCapacity("6");
      setVehicleTypes(["two_wheeler", "four_wheeler"]);
      setSelectedAdminIds([]);
    }
    setBannerAsset(null);
    setError("");
  }, [visible]);

  async function chooseBannerImage() {
    if (submitting) return;
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.8,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) throw new Error("No image was selected.");
      setBannerAsset({ uri: asset.uri, mimeType: asset.mimeType });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not select the ride banner.");
    }
  }

  async function openAdminPicker() {
    if (!userId || submitting) return;
    setAdminPickerOpen(true);
    setFriendsLoading(true);
    setAdminPickerError("");
    try {
      setFriends((await loadFriendRequests(userId, true)).filter((friend) => friend.status === "accepted"));
    } catch (cause) {
      setAdminPickerError(getErrorMessage(cause, "Could not load accepted friends."));
    } finally {
      setFriendsLoading(false);
    }
  }

  function toggleAdmin(friendId: string) {
    if (selectedAdminIds.includes(friendId)) {
      setSelectedAdminIds(selectedAdminIds.filter((id) => id !== friendId));
      return;
    }
    if (selectedAdminIds.length >= 20) {
      setAdminPickerError("Choose no more than 20 co-admins.");
      return;
    }
    setAdminPickerError("");
    setSelectedAdminIds([...selectedAdminIds, friendId]);
  }

  async function submitRide() {
    setError("");
    if (!userId) { setError("Sign in before creating a ride."); return; }
    if (title.trim().length < 3 || title.trim().length > 100) { setError("Ride name must be between 3 and 100 characters."); return; }
    if (start.trim().length < 2 || destination.trim().length < 2) { setError("Add a starting point and destination."); return; }
    if (description.trim().length > 2000) { setError("Description must be 2,000 characters or fewer."); return; }
    const capacityNumber = Number(capacity);
    if (!Number.isInteger(capacityNumber) || capacityNumber < 2 || capacityNumber > 100) { setError("Rider limit must be a whole number from 2 to 100."); return; }
    if (vehicleTypes.length === 0) { setError("Choose at least one vehicle type for this ride."); return; }
    if (!rideToEdit && selectedAdminIds.length + 1 > capacityNumber) { setError("The rider limit must include you and all selected co-admins."); return; }

    if (!startsAt || Number.isNaN(startsAt.getTime())) {
      setError("Choose a date and meet-up time.");
      return;
    }
    if (startsAt.getTime() <= Date.now()) { setError("Choose a future date and time."); return; }

    setSubmitting(true);
    try {
      const bannerImagePath = bannerAsset
        ? await uploadRideBannerImage(userId, rideToEdit?.id ?? "new", bannerAsset)
        : rideToEdit?.bannerImagePath ?? null;
      const ride = rideToEdit
        ? await updateRideDetails(rideToEdit.id, userId, {
          title: title.trim(),
          description: description.trim(),
          startLabel: start.trim(),
          destinationLabel: destination.trim(),
          startsAt: startsAt.toISOString(),
          capacity: capacityNumber,
          vehicleTypes,
          bannerImagePath,
          startCoords,
          destinationCoords,
        })
        : await createRide({
          creatorId: userId,
          title: title.trim(),
          description: description.trim(),
          startLabel: start.trim(),
          destinationLabel: destination.trim(),
          startsAt: startsAt.toISOString(),
          capacity: capacityNumber,
          vehicleTypes,
          bannerImagePath,
          startCoords,
          destinationCoords,
          adminUserIds: selectedAdminIds,
        });
      if (rideToEdit) onUpdated?.(ride);
      else onCreated(ride);
      onClose();
    } catch (cause) {
      setError(getErrorMessage(cause, rideToEdit ? "Could not save ride changes." : "Could not create the ride."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { if (!submitting) onClose(); }}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined}>
        <View style={[styles.sheet, { paddingBottom: Math.max(Platform.OS === "ios" ? 26 : 16, insets.bottom + 12) }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}><View><Text style={styles.eyebrow}>{rideToEdit ? "KEEP YOUR RIDERS IN THE LOOP" : "MAKE ROOM FOR ADVENTURE"}</Text><Text style={styles.heading}>{rideToEdit ? "Edit ride details" : "Plan a new ride"}</Text></View><Pressable accessibilityLabel="Close" disabled={submitting} style={styles.closeButton} onPress={onClose}><X color={colors.muted} size={19} /></Pressable></View>
          <ScrollView ref={formRef} automaticallyAdjustKeyboardInsets={Platform.OS === "ios"} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} showsVerticalScrollIndicator={false} contentContainerStyle={styles.form}>
            <Field label="Ride name" value={title} onChangeText={setTitle} onFocus={focusField} placeholder="Name this ride" maxLength={100} />
            <View style={styles.sectionLabel}><MapPin color={colors.leaf} size={14} /><Text style={styles.sectionText}>YOUR ROUTE</Text></View>
            <LocationField label="Starting point" value={start} placeholder="Choose a meeting point on the map" disabled={submitting} onPress={() => chooseLocation("start")} />
            <LocationField label="Destination" value={destination} placeholder="Choose a destination on the map" disabled={submitting} onPress={() => chooseLocation("destination")} />
            <View style={styles.field}>
              <Text style={styles.label}>RIDE BANNER · OPTIONAL</Text>
              <Pressable accessibilityRole="button" disabled={submitting} onPress={() => void chooseBannerImage()} style={styles.bannerPicker}>
                {(bannerAsset?.uri ?? getImagePublicUrl("ride-banners", rideToEdit?.bannerImagePath ?? null))
                  ? <Image source={{ uri: bannerAsset?.uri ?? getImagePublicUrl("ride-banners", rideToEdit?.bannerImagePath ?? null) ?? undefined }} style={styles.bannerPreview} />
                  : <View style={styles.bannerPlaceholder}><ImagePlus color={colors.leaf} size={19} /><Text style={styles.bannerPlaceholderText}>Add a banner photo</Text></View>}
                <View style={styles.bannerLabel}><ImagePlus color={colors.surface} size={13} /><Text style={styles.bannerLabelText}>{bannerAsset || rideToEdit?.bannerImagePath ? "Change banner" : "Choose image"}</Text></View>
              </Pressable>
            </View>
            <Field label="Description · optional" value={description} onChangeText={setDescription} onFocus={focusField} placeholder="A few details for riders" multiline maxLength={2000} />
            <View style={styles.sectionLabel}><CalendarDays color={colors.leaf} size={14} /><Text style={styles.sectionText}>WHEN & WHO</Text></View>
            <View style={styles.split}><DateTimeField label="Date" mode="date" value={startsAt} onChange={setStartsAt} /><DateTimeField label="Meet-up time" mode="time" value={startsAt} onChange={setStartsAt} /></View>
            <Field label="Rider limit" value={capacity} onChangeText={(value) => setCapacity(value.replace(/\D/g, "").slice(0, 3))} onFocus={focusField} keyboardType="number-pad" maxLength={3} />
            <View style={styles.field}>
              <Text style={styles.label}>VEHICLE TYPES ALLOWED</Text>
              <View style={styles.vehicleOptions}>
                {([
                  ["two_wheeler", "2 wheeler", Bike],
                  ["four_wheeler", "4 wheeler", Car],
                ] as const).map(([type, label, Icon]) => {
                  const selected = vehicleTypes.includes(type);
                  return <Pressable key={type} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setVehicleTypes((current) => selected
                    ? current.filter((value) => value !== type)
                    : [...current, type])} style={[styles.vehicleOption, selected && styles.vehicleOptionSelected]}>
                    <Icon color={selected ? colors.forest : colors.muted} size={16} />
                    <Text style={styles.vehicleOptionText}>{label}</Text>
                    {selected && <Check color={colors.forest} size={14} />}
                  </Pressable>;
                })}
              </View>
              <Text style={styles.vehicleHint}>Riders may bring only a selected vehicle type or request an offered shared seat.</Text>
            </View>
            {!rideToEdit && <>
              <View style={styles.adminBox}><ShieldCheck color={colors.leaf} size={18} /><View style={styles.adminCopy}><Text style={styles.adminTitle}>Ride admin</Text><Text style={styles.adminText}>You’ll be assigned as the ride owner.</Text></View></View>
              <Pressable accessibilityRole="button" disabled={submitting} onPress={() => void openAdminPicker()} style={styles.adminPickerButton}><Users color={colors.forest} size={15} /><Text style={styles.adminPickerText}>Choose co-admins{selectedAdminIds.length ? ` · ${selectedAdminIds.length} selected` : ""}</Text></Pressable>
            </>}
            {!!error && <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: submitting }} disabled={submitting} style={[styles.primaryButton, submitting && styles.submittingButton]} onPress={submitRide}>{submitting ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryText}>{rideToEdit ? "Save changes" : "Create ride"}</Text>}</Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      {adminPickerOpen && <View style={styles.adminPickerBackdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close co-admin picker" onPress={() => setAdminPickerOpen(false)} style={StyleSheet.absoluteFill} />
        <View style={styles.adminPickerPanel}>
          <View style={styles.adminPickerHeader}><Text style={styles.adminPickerTitle}>Choose co-admins</Text><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setAdminPickerOpen(false)}><X color={colors.muted} size={19} /></Pressable></View>
          <Text style={styles.adminPickerHint}>Only accepted friends can be assigned as co-admins.</Text>
          {friendsLoading ? <ActivityIndicator color={colors.leaf} /> : adminPickerError ? <Text accessibilityRole="alert" style={styles.adminPickerError}>{adminPickerError}</Text> : friends.length ? <ScrollView>
            {friends.map((friend) => {
              const selected = selectedAdminIds.includes(friend.otherUserId);
              const initials = friend.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
              return <Pressable key={friend.otherUserId} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => toggleAdmin(friend.otherUserId)} style={styles.adminFriendRow}>
                <Avatar initials={initials} imageUrl={getImagePublicUrl("profile-images", friend.avatarPath)} size={34} />
                <Text numberOfLines={1} style={styles.adminFriendName}>{friend.name}</Text>
                <View style={[styles.adminCheck, selected && styles.adminCheckSelected]}>{selected && <Check color={colors.surface} size={13} />}</View>
              </Pressable>;
            })}
          </ScrollView> : <Text style={styles.adminPickerHint}>No accepted friends to assign.</Text>}
          <Pressable accessibilityRole="button" onPress={() => setAdminPickerOpen(false)} style={styles.adminDone}><Text style={styles.adminDoneText}>Done</Text></Pressable>
        </View>
      </View>}
    </Modal>
  );
}

function Field({ label, style, onFocus, ...inputProps }: Omit<React.ComponentProps<typeof TextInput>, "onFocus"> & { label: string; onFocus?: (y: number) => void }) {
  const fieldY = useRef(0);
  return <View onLayout={(event) => { fieldY.current = event.nativeEvent.layout.y; }} style={[styles.field, style]}><Text style={styles.label}>{label}</Text><TextInput {...inputProps} onFocus={() => onFocus?.(fieldY.current)} style={styles.input} placeholderTextColor={colors.subtle} /></View>;
}

function LocationField({ label, value, placeholder, disabled, onPress }: { label: string; value: string; placeholder: string; disabled: boolean; onPress: () => void }) {
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value || placeholder}`} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.locationButton, disabled && styles.submittingButton]}>
      <MapPin color={colors.leaf} size={15} />
      <Text numberOfLines={2} style={[styles.locationText, !value && styles.locationPlaceholder]}>{value || placeholder}</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "#13251FD9" },
  sheet: { maxHeight: "93%", paddingHorizontal: 19, paddingTop: 9, paddingBottom: Platform.OS === "ios" ? 26 : 16, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: colors.paper },
  sheetHandle: { width: 37, height: 4, alignSelf: "center", marginBottom: 14, borderRadius: 4, backgroundColor: colors.line },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 13, borderBottomWidth: 1, borderBottomColor: colors.line },
  eyebrow: { color: colors.muted, fontSize: 8, fontWeight: "800", letterSpacing: 1 },
  heading: { marginTop: 4, color: colors.ink, fontFamily: "Georgia", fontSize: 25, fontWeight: "500" },
  closeButton: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.track },
  form: { gap: 12, paddingTop: 15, paddingBottom: 5 },
  sectionLabel: { marginTop: 3, flexDirection: "row", alignItems: "center", gap: 7 },
  sectionText: { color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 0.9 },
  field: { gap: 6 },
  label: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  input: { minHeight: 43, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, color: colors.ink, fontSize: 12 },
  locationButton: { minHeight: 43, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface },
  locationText: { flex: 1, color: colors.ink, fontSize: 11, lineHeight: 15 },
  locationPlaceholder: { color: colors.subtle },
  bannerPicker: { minHeight: 125, overflow: "hidden", borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.paleGreen },
  bannerPreview: { width: "100%", height: 145, resizeMode: "cover" },
  bannerPlaceholder: { minHeight: 125, alignItems: "center", justifyContent: "center", gap: 7 },
  bannerPlaceholderText: { color: colors.muted, fontSize: 9, fontWeight: "700" },
  bannerLabel: { position: "absolute", right: 8, bottom: 8, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 14, backgroundColor: "#13251FD9" },
  bannerLabelText: { color: colors.surface, fontSize: 8, fontWeight: "700" },
  split: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  vehicleOptions: { flexDirection: "row", gap: 8 },
  vehicleOption: { flex: 1, minHeight: 42, paddingHorizontal: 9, borderWidth: 1, borderColor: colors.line, borderRadius: 13, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: colors.surface },
  vehicleOptionSelected: { borderColor: colors.forest, backgroundColor: colors.paleGreen },
  vehicleOptionText: { color: colors.ink, fontSize: 9, fontWeight: "700" },
  vehicleHint: { color: colors.muted, fontSize: 8, lineHeight: 12 },
  adminBox: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.paleGreen },
  adminCopy: { flex: 1, gap: 3 },
  adminTitle: { color: colors.ink, fontSize: 10, fontWeight: "700" },
  adminText: { color: colors.muted, fontSize: 8, lineHeight: 12 },
  adminPickerButton: { minHeight: 43, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.surface },
  adminPickerText: { color: colors.forest, fontSize: 9, fontWeight: "700" },
  adminPickerBackdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "center", paddingHorizontal: 22, backgroundColor: "#13251FD9" },
  adminPickerPanel: { maxHeight: "70%", padding: 16, borderRadius: 20, backgroundColor: colors.paper },
  adminPickerHeader: { marginBottom: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  adminPickerTitle: { color: colors.ink, fontFamily: "Georgia", fontSize: 18 },
  adminPickerHint: { marginBottom: 9, color: colors.muted, fontSize: 9 },
  adminPickerError: { marginVertical: 8, color: colors.danger, fontSize: 9 },
  adminFriendRow: { minHeight: 49, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: "row", alignItems: "center", gap: 9 },
  adminFriendName: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: "700" },
  adminCheck: { width: 21, height: 21, borderWidth: 1, borderColor: colors.line, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  adminCheckSelected: { borderColor: colors.forest, backgroundColor: colors.forest },
  adminDone: { minHeight: 40, marginTop: 10, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  adminDoneText: { color: colors.surface, fontSize: 10, fontWeight: "700" },
  errorText: { color: colors.danger, fontSize: 9, lineHeight: 14 },
  primaryButton: { minHeight: 45, marginTop: 3, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest },
  submittingButton: { opacity: 0.7 },
  primaryText: { color: colors.surface, fontSize: 11, fontWeight: "700" },
});