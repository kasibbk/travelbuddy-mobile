import { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { ArrowLeft, Bike, CalendarDays, Car, Check, MessageCircle, Minus, Pencil, Plus, ShieldCheck, UserMinus, UserPlus, Users, X } from "lucide-react-native";
import { ActivityIndicator, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "../../components/app-text";
import { useAuth } from "../../components/auth-provider";
import { useAppRouter } from "../../lib/navigation";
import { formatRideDistance, formatRideDuration } from "../../lib/ride-format";
import { Avatar } from "../../components/avatar";
import { EmptyState } from "../../components/empty-state";
import { ImagePreviewModal } from "../../components/image-preview-modal";
import { CreateRideModal } from "../../components/create-ride-modal";
import { AssignRideAdminModal } from "../../components/assign-ride-admin-modal";
import { InviteRideUsersModal } from "../../components/invite-ride-users-modal";
import { UnifiedMapView } from "../../components/UnifiedMapView";
import { PageScrollLockContext } from "../../components/page-shell";
import { colors } from "../../components/theme";
import { LocationService } from "../../services/location";
import type { AppCoords } from "../../services/location/types";
import {
  AdminRequestData,
  cancelRide,
  cancelRideRequest,
  ConversationData,
  createDirectConversation,
  createFriendRequest,
  endRide,
  FriendData,
  getImagePublicUrl,
  leaveRide,
  loadConversations,
  loadFriendRequests,
  loadRideAdmins,
  loadRideDetails,
  loadRideParticipants,
  loadRideRequests,
  loadUserRideRequests,
  requestRide,
  removeRideAdmin,
  removeRideMember,
  reviewRideRequest,
  RideAdminData,
  RideCardData,
  RideParticipantData,
  RideRequestData,
  RideShareConfirmationData,
  RideShareOfferData,
  RideSharePaymentData,
  RideSharePaymentMethod,
  RideVehicleType,
  confirmRideSharePayment,
  loadRideShareConfirmations,
  loadRideShareOffers,
  loadRideSharePayments,
  saveRideRouteMetrics,
  saveRideShareOffer,
  selectSharedSeatFromHold,
  startRide,
} from "../../lib/app-data";

type RideTab = "Overview" | "Members" | "Requests" | "Shared seats";
type RideRoutePreview =
  | { routeKey: string; status: "ready"; start: AppCoords; destination: AppCoords; points: AppCoords[]; distanceKilometers: number; estimatedDurationMinutes: number }
  | { routeKey: string; status: "error"; error: string };
type YourSharedSeatData = {
  providerId: string;
  providerName: string;
  vehicleType: RideVehicleType | null;
  pricePerSeat: number | null;
  paymentMethod: RideSharePaymentMethod | null;
};

function getErrorMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === "object" && cause !== null && "message" in cause && typeof cause.message === "string") {
    return cause.message;
  }
  return fallback;
}

export default function RideDetailsScreen() {
  const router = useAppRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, userId } = useAuth();
  const [ride, setRide] = useState<RideCardData | null>(null);
  const [participants, setParticipants] = useState<RideParticipantData[]>([]);
  const [shareOffers, setShareOffers] = useState<RideShareOfferData[]>([]);
  const [sharePayments, setSharePayments] = useState<RideSharePaymentData[]>([]);
  const [shareConfirmations, setShareConfirmations] = useState<RideShareConfirmationData[]>([]);
  const [admins, setAdmins] = useState<RideAdminData[]>([]);
  const [requests, setRequests] = useState<AdminRequestData[]>([]);
  const [friendships, setFriendships] = useState<FriendData[]>([]);
  const [requestState, setRequestState] = useState<RideRequestData | null>(null);
  const [conversation, setConversation] = useState<ConversationData | null>(null);
  const [directConversations, setDirectConversations] = useState<ConversationData[]>([]);
  const [tab, setTab] = useState<RideTab>("Overview");
  const [isOwner, setIsOwner] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canSeeMembers, setCanSeeMembers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mapInteracting, setMapInteracting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cancelDialog, setCancelDialog] = useState(false);
  const [leaveDialog, setLeaveDialog] = useState(false);
  const [startDialog, setStartDialog] = useState(false);
  const [endDialog, setEndDialog] = useState(false);
  const [editDialog, setEditDialog] = useState(false);
  const [assignAdminDialog, setAssignAdminDialog] = useState(false);
  const [inviteUsersDialog, setInviteUsersDialog] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string; role: "admin" | "member" } | null>(null);
  const [routePreview, setRoutePreview] = useState<RideRoutePreview | null>(null);
  const [bannerPreviewOpen, setBannerPreviewOpen] = useState(false);
  const [requestDialog, setRequestDialog] = useState(false);
  const [requestMode, setRequestMode] = useState<"own_vehicle" | "ride_share">("own_vehicle");
  const [requestVehicleType, setRequestVehicleType] = useState<RideVehicleType>("two_wheeler");
  const [requestProviderId, setRequestProviderId] = useState<string | null>(null);
  const [offerDialog, setOfferDialog] = useState(false);
  const [offerVehicleType, setOfferVehicleType] = useState<RideVehicleType>("two_wheeler");
  const [offerSeats, setOfferSeats] = useState("1");
  const [offerCustomCost, setOfferCustomCost] = useState("0");
  const [offerPaymentMethod, setOfferPaymentMethod] = useState<RideSharePaymentMethod>("cash");
  const [holdProviderId, setHoldProviderId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  useFocusEffect(useCallback(() => {
    if (!ready || !userId || !id || Array.isArray(id)) return;
    const viewerId = userId;
    let active = true;
    setError("");
    async function load() {
      try {
        const [rideRow, ownRequests, adminRows, allFriendships, conversations, shareOfferRows] = await Promise.all([
          loadRideDetails(id, viewerId, true),
          loadUserRideRequests(viewerId, true),
          loadRideAdmins([id], viewerId, true),
          loadFriendRequests(viewerId),
          loadConversations(viewerId),
          loadRideShareOffers(id),
        ]);
        if (!active) return;
        if (!rideRow) throw new Error("This ride is unavailable.");
        const currentRequest = ownRequests.find((request) => request.rideId === id) ?? null;
        const owned = rideRow.creatorId === viewerId;
        const admin = !!adminRows[id]?.some((item) => item.userId === viewerId);
        const approved = currentRequest?.status === "approved";
        const maySeeMembers = owned || admin || approved;
        setRide(rideRow);
        setAdmins(adminRows[id] ?? []);
        setRequestState(currentRequest);
        setFriendships(allFriendships);
        setIsOwner(owned);
        setIsAdmin(admin && !owned);
        setDirectConversations(conversations.filter((item) => item.kind === "direct"));
        setConversation(conversations.find((item) => item.kind === "ride" && item.rideId === id) ?? null);
        const [rideRequests, rideParticipants, sharePaymentRows, shareConfirmationRows] = await Promise.all([
          owned || admin ? loadRideRequests(id, viewerId, true) : Promise.resolve([] as AdminRequestData[]),
          maySeeMembers ? loadRideParticipants(id, viewerId, true) : Promise.resolve([] as RideParticipantData[]),
          owned || admin ? loadRideSharePayments(id) : Promise.resolve([] as RideSharePaymentData[]),
          maySeeMembers && !owned && !admin ? loadRideShareConfirmations(id) : Promise.resolve([] as RideShareConfirmationData[]),
        ]);
        setRequests(rideRequests);
        setParticipants(rideParticipants);
        setCanSeeMembers(maySeeMembers);
        setShareOffers(shareOfferRows);
        setSharePayments(sharePaymentRows);
        setShareConfirmations(shareConfirmationRows);
      } catch (cause) {
        if (active) setError(getErrorMessage(cause, "Could not load this ride."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [ready, userId, id]));

  const routeLabel = ride?.route ?? "";
  const routeKey = ride
    ? `${ride.id}:${routeLabel}:${ride.startCoords?.lat ?? ""},${ride.startCoords?.lng ?? ""}:${ride.destinationCoords?.lat ?? ""},${ride.destinationCoords?.lng ?? ""}`
    : "";

  useEffect(() => {
    if (!routeLabel || !routeKey) return;
    let active = true;
    async function calculateRoute() {
      try {
        const [startLabel, destinationLabel] = routeLabel.split(" → ");
        const start = ride?.startCoords ?? await LocationService.geocodeAddress(startLabel);
        if (!start) throw new Error("Could not find the ride starting point on the map.");
        const destination = ride?.destinationCoords ?? await LocationService.geocodeAddress(destinationLabel);
        if (!destination) throw new Error("Could not find the ride destination on the map.");
        const route = await LocationService.getRoute(start, destination);
        if (active) setRoutePreview({ routeKey, status: "ready", start, destination, ...route });
      } catch (cause) {
        if (active) {
          setRoutePreview({
            routeKey,
            status: "error",
            error: cause instanceof Error ? cause.message : "Could not calculate the route preview.",
          });
        }
      }
    }
    void calculateRoute();
    return () => { active = false; };
  }, [routeKey, routeLabel, ride?.startCoords, ride?.destinationCoords]);

  useEffect(() => {
    if (!userId || !isOwner || !ride || (typeof ride.distanceMeters === "number" && typeof ride.estimatedDurationMinutes === "number")) return;
    if (routePreview?.routeKey !== routeKey || routePreview.status !== "ready") return;
    let active = true;
    void saveRideRouteMetrics(ride.id, userId, routePreview).then(() => {
      if (active) {
        setRide((current) => current?.id === ride.id ? {
          ...current,
          distanceMeters: Math.round(routePreview.distanceKilometers * 1000),
          estimatedDurationMinutes: routePreview.estimatedDurationMinutes,
          startCoords: routePreview.start,
          destinationCoords: routePreview.destination,
          distance: formatRideDistance(routePreview.distanceKilometers),
          duration: formatRideDuration(routePreview.estimatedDurationMinutes),
        } : current);
      }
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not save route estimates.");
    });
    return () => { active = false; };
  }, [userId, isOwner, ride, routePreview, routeKey]);

  async function handleRequest() {
    if (!userId || !ride || busy) return;
    setBusy(true);
    setError("");
    try {
      if (requestState?.status === "pending") {
        await cancelRideRequest(requestState.id, userId);
        setRequestState({ ...requestState, status: "cancelled" });
      } else {
        setRequestVehicleType(ride.allowedVehicleTypes[0]);
        setRequestMode("own_vehicle");
        setRequestProviderId(null);
        setRequestDialog(true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your request.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancel() {
    if (!ride || !isOwner || busy) return;
    setBusy(true);
    setError("");
    try {
      await cancelRide(ride.id, userId ?? "");
      setRide({ ...ride, status: "cancelled" });
      setRequests([]);
      setCancelDialog(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel this ride.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmStart() {
    if (!userId || !ride || !(isOwner || isAdmin) || busy) return;
    setBusy(true);
    setError("");
    try {
      await startRide(ride.id, userId);
      setRide({ ...ride, status: "started" });
      setRequests([]);
      setStartDialog(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start this ride.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnd() {
    if (!userId || !ride || !(isOwner || isAdmin) || busy) return;
    setBusy(true);
    setError("");
    try {
      await endRide(ride.id, userId);
      setRide({ ...ride, status: "completed" });
      setEndDialog(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not end this ride.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRideRequest() {
    if (!userId || !ride || busy) return;
    const selectedOffer = requestMode === "ride_share"
      ? shareOffers.find((offer) => offer.providerId === requestProviderId && offer.remainingSeats > 0)
      : null;
    if (requestMode === "ride_share" && !selectedOffer) {
      setError("Choose a shared seat that is still available.");
      return;
    }
    const vehicleType = selectedOffer?.vehicleType ?? requestVehicleType;
    setBusy(true);
    setError("");
    try {
      setRequestState(await requestRide(ride.id, userId, {
        vehicleType,
        shareProviderId: selectedOffer?.providerId ?? null,
      }));
      setRequestDialog(false);
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not request a spot."));
    } finally {
      setBusy(false);
    }
  }

  function openOfferDialog() {
    if (requestState?.status === "approved" && requestState.shareProviderId) return;
    const currentOffer = shareOffers.find((offer) => offer.providerId === userId);
    setOfferVehicleType(joinedVehicleType ?? currentOffer?.vehicleType ?? offerVehicleTypes[0] ?? "two_wheeler");
    setOfferSeats(String(currentOffer?.offeredSeats ?? 0));
    setOfferCustomCost(String(currentOffer?.customCost ?? 0));
    setOfferPaymentMethod(currentOffer?.paymentMethod ?? "cash");
    setOfferDialog(true);
  }

  async function submitShareOffer() {
    if (!ride || !userId || busy) return;
    const seatCount = Number(offerSeats);
    const customCost = Number(offerCustomCost);
    if (!Number.isInteger(seatCount) || seatCount < minOfferSeats || seatCount > maxOfferSeats) {
      setError(`Choose between ${minOfferSeats} and ${maxOfferSeats} shared seats for this vehicle.`);
      return;
    }
    if (!Number.isFinite(customCost) || customCost < 0 || customCost > 1_000_000) {
      setError("Enter a valid additional trip cost.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveRideShareOffer({
        rideId: ride.id,
        vehicleType: offerVehicleType,
        offeredSeats: seatCount,
        customCost,
        paymentMethod: offerPaymentMethod,
      });
      setShareOffers(await loadRideShareOffers(ride.id));
      setOfferDialog(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your shared seats.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmSharePayment(bookingId: string) {
    if (!ride || busy) return;
    setBusy(true);
    setError("");
    try {
      await confirmRideSharePayment(bookingId);
      if (isOwner || isAdmin) {
        setSharePayments(await loadRideSharePayments(ride.id));
      } else {
        setShareConfirmations(await loadRideShareConfirmations(ride.id));
      }
      setShareOffers(await loadRideShareOffers(ride.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not confirm this payment.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmLeave() {
    if (!ride || !requestState || (requestState.status !== "approved" && requestState.status !== "on_hold") || busy) return;
    setBusy(true);
    setError("");
    try {
      await leaveRide(ride.id, userId ?? "");
      router.replace("/(tabs)/rides");
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not leave this ride."));
      setBusy(false);
    }
  }

  async function claimHoldSeat() {
    if (!ride || !userId || !holdProviderId || busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await selectSharedSeatFromHold(ride.id, holdProviderId, userId);
      setRequestState(updated);
      setHoldProviderId(null);
      const [participantRows, shareOfferRows, shareConfirmationRows, conversations] = await Promise.all([
        loadRideParticipants(ride.id, userId, true),
        loadRideShareOffers(ride.id),
        loadRideShareConfirmations(ride.id),
        loadConversations(userId, true),
      ]);
      setParticipants(participantRows);
      setCanSeeMembers(true);
      setShareOffers(shareOfferRows);
      setShareConfirmations(shareConfirmationRows);
      setConversation(conversations.find((item) => item.kind === "ride" && item.rideId === ride.id) ?? null);
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not claim this shared seat."));
      await refreshDetails();
    } finally {
      setBusy(false);
    }
  }

  async function addFriend(participantId: string) {
    if (!userId || busy) return;
    setBusy(true);
    setError("");
    try {
      await createFriendRequest(userId, participantId);
      setFriendships(await loadFriendRequests(userId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send a friend request.");
    } finally {
      setBusy(false);
    }
  }

  async function openFriendChat(participantId: string, displayName: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const existing = directConversations.find((item) => item.otherUserId === participantId);
      const conversationId = existing?.id ?? await createDirectConversation(participantId, userId ?? "");
      router.push({ pathname: "/chat/[id]", params: { id: conversationId, title: displayName } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open this conversation.");
    } finally {
      setBusy(false);
    }
  }

  async function review(request: AdminRequestData, decision: "approved" | "declined") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await reviewRideRequest(request.id, decision, userId ?? "");
      setRequests((current) => current.filter((item) => item.id !== request.id));
      if (decision === "approved") {
        const [participantRows, sharePaymentRows, shareOfferRows] = await Promise.all([
          loadRideParticipants(request.rideId, userId ?? "", true),
          loadRideSharePayments(request.rideId),
          loadRideShareOffers(request.rideId),
        ]);
        setParticipants(participantRows);
        setSharePayments(sharePaymentRows);
        setShareOffers(shareOfferRows);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not review this request.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemoveParticipant() {
    if (!userId || !ride || !removeTarget || busy) return;
    setBusy(true);
    setError("");
    const target = removeTarget;
    try {
      if (target.role === "admin") {
        await removeRideAdmin(ride.id, target.id, userId);
        setAdmins((current) => current.filter((admin) => admin.userId !== target.id));
      } else {
        await removeRideMember(ride.id, target.id, userId);
      }
      setRemoveTarget(null);
      try {
        const [participantRows, sharePaymentRows, shareOfferRows] = await Promise.all([
          loadRideParticipants(ride.id, userId, true),
          loadRideSharePayments(ride.id),
          loadRideShareOffers(ride.id),
        ]);
        setParticipants(participantRows);
        setSharePayments(sharePaymentRows);
        setShareOffers(shareOfferRows);
      } catch (cause) {
        setError(`Removed ${target.name}, but ride details could not be refreshed: ${cause instanceof Error ? cause.message : "Refresh the page to see the latest details."}`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove this rider.");
      setRemoveTarget(null);
    } finally {
      setBusy(false);
    }
  }

  async function refreshDetails() {
    if (!userId || !id || Array.isArray(id) || refreshing) return;
    setRefreshing(true);
    setError("");
    try {
      const [rideRow, ownRequests, adminRows, allFriendships, conversations, shareOfferRows] = await Promise.all([
        loadRideDetails(id, userId, true),
        loadUserRideRequests(userId, true),
        loadRideAdmins([id], userId, true),
        loadFriendRequests(userId, true),
        loadConversations(userId, true),
        loadRideShareOffers(id),
      ]);
      if (!rideRow) throw new Error("This ride is unavailable.");
      const currentRequest = ownRequests.find((request) => request.rideId === id) ?? null;
      const owned = rideRow.creatorId === userId;
      const admin = !!adminRows[id]?.some((item) => item.userId === userId);
      const maySeeMembers = owned || admin || currentRequest?.status === "approved";
      const [rideRequests, rideParticipants, sharePaymentRows, shareConfirmationRows] = await Promise.all([
        owned || admin ? loadRideRequests(id, userId, true) : Promise.resolve([] as AdminRequestData[]),
        maySeeMembers ? loadRideParticipants(id, userId, true) : Promise.resolve([] as RideParticipantData[]),
        owned || admin ? loadRideSharePayments(id) : Promise.resolve([] as RideSharePaymentData[]),
        maySeeMembers && !owned && !admin ? loadRideShareConfirmations(id) : Promise.resolve([] as RideShareConfirmationData[]),
      ]);
      setRide(rideRow);
      setAdmins(adminRows[id] ?? []);
      setRequestState(currentRequest);
      setFriendships(allFriendships);
      setIsOwner(owned);
      setIsAdmin(admin && !owned);
      setDirectConversations(conversations.filter((item) => item.kind === "direct"));
      setConversation(conversations.find((item) => item.kind === "ride" && item.rideId === id) ?? null);
      setRequests(rideRequests);
      setParticipants(rideParticipants);
      setCanSeeMembers(maySeeMembers);
      setShareOffers(shareOfferRows);
      setSharePayments(sharePaymentRows);
      setShareConfirmations(shareConfirmationRows);
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not refresh this ride."));
    } finally {
      setRefreshing(false);
    }
  }

  const tabs: RideTab[] = isOwner || isAdmin
    ? ["Overview", "Members", "Requests", "Shared seats"]
    : ["Overview", "Members", "Shared seats"];
  const startDate = ride ? new Date(ride.startsAt).toLocaleString(undefined, { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const currentRoutePreview = routePreview?.routeKey === routeKey ? routePreview : null;
  const calculatedDistance = currentRoutePreview?.status === "ready"
    ? formatRideDistance(currentRoutePreview.distanceKilometers)
    : null;
  const calculatedDuration = currentRoutePreview?.status === "ready"
    ? formatRideDuration(currentRoutePreview.estimatedDurationMinutes)
    : null;
  const bannerUrl = getImagePublicUrl("ride-banners", ride?.bannerImagePath ?? null);
  const rideStartTime = ride ? new Date(ride.startsAt).getTime() : Number.NaN;
  const effectiveRideStatus = ride?.status === "open" && rideStartTime + 24 * 60 * 60 * 1000 <= now
    ? "expired"
    : ride?.status;
  const effectiveRequestStatus = requestState?.status === "on_hold"
    && (effectiveRideStatus !== "open" || rideStartTime <= now)
    ? "declined"
    : requestState?.status;
  const isOnHold = !isOwner && !isAdmin && effectiveRequestStatus === "on_hold";
  const openHoldOffers = shareOffers.filter((offer) => offer.providerId !== userId && offer.remainingSeats > 0);
  const canStartRide = !!ride && (isOwner || isAdmin) && effectiveRideStatus === "open"
    && rideStartTime <= now && now < rideStartTime + 24 * 60 * 60 * 1000;
  const sharedSeatsActive = !!ride && (ride.status === "open" || ride.status === "started");
  const joinedVehicleType = participants.find((person) => person.userId === userId)?.vehicleType ?? null;
  const offerVehicleTypes = ride
    ? joinedVehicleType ? [joinedVehicleType] : ride.allowedVehicleTypes
    : [];
  const maxOfferSeats = seatLimitForVehicle(offerVehicleType);
  const ownShareOffer = shareOffers.find((offer) => offer.providerId === userId);
  const bookedOfferSeats = ownShareOffer ? ownShareOffer.offeredSeats - ownShareOffer.remainingSeats : 0;
  const minOfferSeats = Math.min(bookedOfferSeats, maxOfferSeats);
  const pendingSharePayments = sharePayments.filter((payment) => payment.paymentStatus === "pending").length;
  const selectedShareOffer = requestState?.shareProviderId
    ? shareOffers.find((offer) => offer.providerId === requestState.shareProviderId)
    : undefined;
  const yourSharedSeat: YourSharedSeatData | null = requestState?.status === "approved" && requestState.shareProviderId
    ? {
      providerId: requestState.shareProviderId,
      providerName: participants.find((participant) => participant.userId === requestState.shareProviderId)?.displayName
        ?? selectedShareOffer?.providerName
        ?? "Ride participant",
      vehicleType: requestState.vehicleType ?? selectedShareOffer?.vehicleType ?? null,
      pricePerSeat: selectedShareOffer?.pricePerSeat ?? null,
      paymentMethod: selectedShareOffer?.paymentMethod ?? null,
    }
    : null;

  return <View style={styles.screen}>
    <View style={styles.header}><Pressable accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.ink} size={19} /></Pressable><Text style={styles.headerTitle}>Ride details</Text><View style={{ flex: 1 }} />{conversation && <Pressable accessibilityLabel="Open ride chat" onPress={() => router.push({ pathname: "/chat/[id]", params: { id: conversation.id } })} style={styles.headerAction}><MessageCircle color={colors.forest} size={18} /></Pressable>}</View>
    <ImagePreviewModal imageUrl={bannerUrl} visible={bannerPreviewOpen} label={ride?.title ?? "Ride"} onClose={() => setBannerPreviewOpen(false)} />
    {loading ? <ActivityIndicator color={colors.leaf} style={styles.loader} /> : error && !ride ? <EmptyState icon={CalendarDays} title="Ride unavailable" description={error} /> : ride ? <>
      <PageScrollLockContext.Provider value={setMapInteracting}>
        <ScrollView scrollEnabled={!mapInteracting} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshDetails} tintColor={colors.leaf} colors={[colors.leaf]} />} contentContainerStyle={styles.content}>
        <View style={styles.hero}>{bannerUrl && <Pressable accessibilityRole="button" accessibilityLabel={`View ${ride.title} banner`} onPress={() => setBannerPreviewOpen(true)} style={styles.bannerPressable}><Image source={{ uri: bannerUrl }} style={styles.banner} /></Pressable>}<Text style={styles.status}>{effectiveRideStatus === "started" ? "IN PROGRESS" : effectiveRideStatus === "cancelled" ? "CANCELLED" : effectiveRideStatus === "completed" ? "COMPLETED" : effectiveRideStatus === "expired" ? "EXPIRED" : "OPEN RIDE"}</Text><Text style={styles.title}>{ride.title}</Text><Text style={styles.route}>{ride.route}</Text><View style={styles.meta}><CalendarDays color={colors.leaf} size={15} /><Text style={styles.metaText}>{startDate}</Text></View></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow}>{tabs.map((item) => <Pressable key={item} onPress={() => setTab(item)} style={[styles.tab, item === tab && styles.activeTab]}><Text style={[styles.tabText, item === tab && styles.activeTabText]}>{item}{item === "Requests" && requests.length ? ` · ${requests.length}` : ""}</Text></Pressable>)}</ScrollView>

        {tab === "Overview" ? <View style={styles.panel}>
          <Text style={styles.sectionTitle}>About this ride</Text><Text style={styles.description}>{ride.description || "No additional details."}</Text>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Host</Text>
            {isOwner
              ? <Text style={styles.detailValue}>{ride.host}</Text>
              : <Pressable accessibilityRole="button" accessibilityLabel={`View ${ride.host}'s profile`} hitSlop={6} onPress={() => router.push({ pathname: "/users/[id]", params: { id: ride.creatorId } })}>
                  <Text style={[styles.detailValue, styles.inlineLink]}>{ride.host}</Text>
                </Pressable>}
          </View>
          <View style={styles.detailRow}><Text style={styles.detailLabel}>Distance</Text><Text style={styles.detailValue}>{calculatedDistance ?? (currentRoutePreview?.status === "error" ? ride.distance : "Calculating route…")}</Text></View>
          <View style={styles.detailRow}><Text style={styles.detailLabel}>Estimated time</Text><Text style={styles.detailValue}>{calculatedDuration ?? (currentRoutePreview?.status === "error" ? ride.duration : "Calculating route…")}</Text></View>
          <View style={styles.detailRow}><Text style={styles.detailLabel}>Rider limit</Text><Text style={styles.detailValue}>{ride.capacity}</Text></View>
          <View style={styles.detailRow}><Text style={styles.detailLabel}>Allowed vehicles</Text><Text style={styles.detailValue}>{ride.allowedVehicleTypes.map(vehicleLabel).join(" + ")}</Text></View>
          {sharedSeatsActive && <Pressable accessibilityRole="button" disabled={busy || !canSeeMembers || !!yourSharedSeat} onPress={openOfferDialog} style={[styles.secondaryButton, styles.editButton, (busy || !canSeeMembers || yourSharedSeat) && styles.offerButtonDisabled]}><Users color={yourSharedSeat ? colors.muted : colors.forest} size={14} /><Text style={[styles.secondaryText, yourSharedSeat && styles.offerButtonTextDisabled]}>{yourSharedSeat ? "Travelling in a shared seat" : canSeeMembers ? shareOffers.some((offer) => offer.providerId === userId) ? "Manage shared seats" : "Offer shared seats" : "Offer seats after approval"}</Text></Pressable>}
          <Text style={styles.routeMapTitle}>{effectiveRideStatus === "started" ? "Live rider map · tap for full screen" : "Route map · tap for full screen"}</Text>
          {currentRoutePreview?.status === "ready"
            ? <UnifiedMapView
              userLocation={currentRoutePreview.start}
              destinationLocation={currentRoutePreview.destination}
              routePoints={currentRoutePreview.points}
              fitToMarkers
              userLocationTitle="Starting point"
              destinationTitle="Destination"
              onMapPress={() => router.push({ pathname: "/rides/[id]/map", params: { id: ride.id } })}
              style={styles.routeMap}
            />
            : currentRoutePreview?.status === "error"
              ? <Text accessibilityRole="alert" style={styles.routeMapError}>Route preview unavailable: {currentRoutePreview.error}</Text>
              : <View style={styles.routeMapLoading}><ActivityIndicator size="small" color={colors.leaf} /><Text style={styles.routeMapLoadingText}>Calculating route…</Text></View>}
          {effectiveRideStatus === "started" && canSeeMembers && <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/rides/[id]/map", params: { id: ride.id } })} style={styles.primaryButton}><Text style={styles.primaryText}>Open live rider map</Text></Pressable>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {canStartRide && <Pressable accessibilityRole="button" disabled={busy} onPress={() => setStartDialog(true)} style={[styles.primaryButton, busy && styles.actionBusy]}><Text style={styles.primaryText}>Start ride</Text></Pressable>}
          {(isOwner || isAdmin) && ride.status === "started" && <Pressable accessibilityRole="button" disabled={busy || pendingSharePayments > 0} onPress={() => setEndDialog(true)} style={[styles.dangerButton, (busy || pendingSharePayments > 0) && styles.actionBusy]}><Text style={styles.dangerText}>{pendingSharePayments ? `${pendingSharePayments} payment${pendingSharePayments === 1 ? "" : "s"} awaiting confirmation` : "End ride"}</Text></Pressable>}
          {effectiveRideStatus === "open" && rideStartTime > now && isOwner && <Pressable accessibilityRole="button" onPress={() => setEditDialog(true)} style={[styles.secondaryButton, styles.editButton]}><Pencil color={colors.forest} size={14} /><Text style={styles.secondaryText}>Edit ride details</Text></Pressable>}
          {effectiveRideStatus === "open" && isOwner && <Pressable accessibilityRole="button" onPress={() => setCancelDialog(true)} style={styles.dangerButton}><X color={colors.danger} size={15} /><Text style={styles.dangerText}>Cancel ride for everyone</Text></Pressable>}
          {isOnHold && <View style={styles.holdCard}>
            <Text style={styles.holdTitle}>{openHoldOffers.length ? "Your seat provider left" : "Your spot is on hold"}</Text>
            <Text style={styles.holdMessage}>{openHoldOffers.length
              ? "Choose another open shared seat below to rejoin the ride, or leave the ride. Unclaimed on-hold spots are declined once the ride start time begins."
              : "Your seat provider left and no shared seats are open right now. Your spot stays on hold until someone offers a seat, and will be declined once the ride start time begins."}</Text>
            {openHoldOffers.length > 0 && <View style={styles.optionList}>{openHoldOffers.map((offer) => {
              const selected = holdProviderId === offer.providerId;
              return <Pressable key={offer.providerId} accessibilityRole="radio" accessibilityState={{ checked: selected }} disabled={busy} onPress={() => setHoldProviderId(offer.providerId)} style={[styles.shareOption, selected && styles.shareOptionSelected]}>
                <View style={styles.optionCopy}>
                  <Text style={styles.optionTitle}>
                    {offer.providerId !== userId
                      ? <Text onPress={() => router.push({ pathname: "/users/[id]", params: { id: offer.providerId } })} style={styles.inlineLink}>{offer.providerName}</Text>
                      : offer.providerName}
                    {` · ${vehicleLabel(offer.vehicleType)}`}
                  </Text>
                  <Text style={styles.optionSubtitle}>{offer.remainingSeats} seat{offer.remainingSeats === 1 ? "" : "s"} left · ₹{offer.pricePerSeat.toFixed(2)} per seat · {offer.paymentMethod.toUpperCase()}</Text>
                </View>
                {selected && <Check color={colors.forest} size={16} />}
              </Pressable>;
            })}</View>}
            {openHoldOffers.length > 0 && <Pressable accessibilityRole="button" disabled={busy || !openHoldOffers.some((offer) => offer.providerId === holdProviderId)} onPress={() => void claimHoldSeat()} style={[styles.primaryButton, (busy || !openHoldOffers.some((offer) => offer.providerId === holdProviderId)) && styles.actionBusy]}>
              {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryText}>Select shared seat</Text>}
            </Pressable>}
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => setLeaveDialog(true)} style={styles.dangerButton}><Text style={styles.dangerText}>Leave ride</Text></Pressable>
          </View>}
          {effectiveRideStatus === "open" && !isOwner && !isAdmin && requestState?.status === "approved" && <Pressable accessibilityRole="button" disabled={busy} onPress={() => setLeaveDialog(true)} style={styles.secondaryButton}><Text style={styles.secondaryText}>Leave ride</Text></Pressable>}
          {effectiveRideStatus === "open" && !isOwner && !isAdmin && requestState?.status !== "approved" && !isOnHold && (rideStartTime > now || requestState?.status === "pending") && <Pressable accessibilityRole="button" disabled={busy} onPress={handleRequest} style={styles.primaryButton}>{busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.primaryText}>{requestState?.status === "pending" ? "Cancel request" : "Request a spot"}</Text>}</Pressable>}
          {conversation && <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/chat/[id]", params: { id: conversation.id } })} style={styles.chatButton}><MessageCircle color={colors.surface} size={15} /><Text style={styles.primaryText}>Go to ride chat</Text></Pressable>}
          {effectiveRideStatus === "open" && isOwner && <Pressable accessibilityRole="button" disabled={busy} onPress={() => setAssignAdminDialog(true)} style={styles.secondaryButton}><ShieldCheck color={colors.forest} size={15} /><Text style={styles.secondaryText}>Add co-admins</Text></Pressable>}
          {effectiveRideStatus === "open" && (isOwner || isAdmin) && <Pressable accessibilityRole="button" disabled={busy} onPress={() => setInviteUsersDialog(true)} style={styles.secondaryButton}><UserPlus color={colors.forest} size={15} /><Text style={styles.secondaryText}>Invite friends to ride</Text></Pressable>}
        </View> : tab === "Members" ? canSeeMembers ? participants.length ? <View style={styles.list}>{participants.map((person) => {
          const relationship = friendships.find((friend) => friend.otherUserId === person.userId);
          const isSelf = person.userId === userId;
          const canRemoveMember = !isSelf && person.role === "member" && (isOwner || isAdmin) && (ride.status === "open" || ride.status === "started");
          const canRemoveAdmin = !isSelf && person.role === "admin" && isOwner && (ride.status === "open" || ride.status === "started");
          const showChat = !isSelf && relationship?.status === "accepted";
          const showRespond = !isSelf && relationship?.status === "pending" && relationship.direction === "incoming";
          const isOutgoingPending = !isSelf && relationship?.status === "pending" && relationship.direction === "outgoing";
          const showAddFriend = !isSelf && !showChat && !showRespond && !isOutgoingPending;
          return <View key={person.userId} style={styles.personRow}>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: isSelf }} disabled={isSelf} onPress={() => router.push({ pathname: "/users/[id]", params: { id: person.userId } })} style={styles.personLink}><Avatar initials={person.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", person.avatarPath)} size={38} /><View style={styles.personCopy}><Text style={[styles.personName, !isSelf && styles.inlineLink]}>{person.displayName}{isSelf ? " · You" : ""}</Text><Text style={styles.personRole}>{person.role}{person.vehicleType ? ` · ${vehicleLabel(person.vehicleType)}` : ""}</Text></View></Pressable>
            {!isSelf && <View style={styles.memberActions}>
              {showChat
                ? <Pressable accessibilityRole="button" accessibilityLabel={`Chat with ${person.displayName}`} disabled={busy} onPress={() => openFriendChat(person.userId, person.displayName)} style={[styles.smallAction, busy && styles.actionBusy]}>{busy ? <ActivityIndicator size="small" color={colors.forest} /> : <><MessageCircle color={colors.forest} size={13} /><Text style={styles.smallActionText}>Chat</Text></>}</Pressable>
                : showRespond
                  ? <Pressable accessibilityRole="button" accessibilityLabel={`Respond to ${person.displayName}'s friend request`} disabled={busy} onPress={() => router.push({ pathname: "/users/[id]", params: { id: person.userId } })} style={styles.smallAction}><Text style={styles.smallActionText}>Respond</Text></Pressable>
                  : showAddFriend
                    ? <Pressable accessibilityRole="button" accessibilityLabel={`Add ${person.displayName} as a friend`} disabled={busy} onPress={() => addFriend(person.userId)} style={[styles.smallAction, busy && styles.actionBusy]}><UserPlus color={colors.forest} size={13} /><Text style={styles.smallActionText}>Add friend</Text></Pressable>
                    : null}
              {canRemoveMember
                ? <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${person.displayName} from ride`} disabled={busy} onPress={() => setRemoveTarget({ id: person.userId, name: person.displayName, role: "member" })} style={[styles.smallAction, styles.removeAction, busy && styles.actionBusy]}><UserMinus color="#9B493C" size={13} /><Text style={[styles.smallActionText, styles.removeText]}>Remove</Text></Pressable>
                : canRemoveAdmin
                  ? <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${person.displayName} as co-admin`} disabled={busy} onPress={() => setRemoveTarget({ id: person.userId, name: person.displayName, role: "admin" })} style={[styles.smallAction, styles.removeAction, busy && styles.actionBusy]}><UserMinus color="#9B493C" size={13} /><Text style={[styles.smallActionText, styles.removeText]}>Remove admin</Text></Pressable>
                  : null}
            </View>}
          </View>;
        })}</View> : <EmptyState icon={Users} title="No members yet" description="Ride owners and approved riders will appear here." /> : <EmptyState icon={ShieldCheck} title="Members are private" description="Request and get approved to see who’s riding." />
          : tab === "Shared seats" ? <SharedSeatsPanel
            canOffer={canSeeMembers && (ride.status === "open" || ride.status === "started")}
            active={sharedSeatsActive}
            currentUserId={userId}
            offers={shareOffers}
            yourSeat={yourSharedSeat}
            payments={sharePayments}
            confirmations={shareConfirmations}
            onOfferSeats={openOfferDialog}
            onOpenUser={(targetId) => router.push({ pathname: "/users/[id]", params: { id: targetId } })}
            onConfirmPayment={(bookingId) => void confirmSharePayment(bookingId)}
            busy={busy}
          />
            : requests.length ? <View style={styles.list}>{requests.map((request) => {
              const provider = shareOffers.find((offer) => offer.providerId === request.shareProviderId);
              const isSelfRequest = request.userId === userId;
              return <View key={request.id} style={styles.personRow}>
                <Pressable accessibilityRole="button" accessibilityLabel={`View ${request.riderName}'s profile`} disabled={isSelfRequest} onPress={() => router.push({ pathname: "/users/[id]", params: { id: request.userId } })} style={styles.personLink}>
                  <Avatar initials={request.riderName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()} imageUrl={getImagePublicUrl("profile-images", request.avatarPath)} size={38} />
                  <View style={styles.personCopy}>
                    <Text style={[styles.personName, !isSelfRequest && styles.inlineLink]}>{request.riderName}</Text>
                    <Text style={styles.personRole}>
                      {request.message || "Requested a spot"}
                      {request.vehicleType ? ` · ${vehicleLabel(request.vehicleType)}` : ""}
                      {provider ? <>{" · Sharing with "}{provider.providerId !== userId
                        ? <Text onPress={() => router.push({ pathname: "/users/[id]", params: { id: provider.providerId } })} style={styles.inlineLink}>{provider.providerName}</Text>
                        : provider.providerName}</> : null}
                    </Text>
                  </View>
                </Pressable>
                <Pressable accessibilityLabel={`Approve ${request.riderName}`} disabled={busy} onPress={() => review(request, "approved")} style={styles.approveAction}>{busy ? <ActivityIndicator size="small" color={colors.forest} /> : <Check color={colors.forest} size={17} />}</Pressable>
                <Pressable accessibilityLabel={`Decline ${request.riderName}`} disabled={busy} onPress={() => review(request, "declined")} style={styles.declineAction}><X color={colors.danger} size={16} /></Pressable>
              </View>;
            })}</View> : <EmptyState icon={ShieldCheck} title="No requests yet" description="Pending join requests will appear in this tab." />}
        </ScrollView>
      </PageScrollLockContext.Provider>
    </> : null}

    {!!error && !!ride && <Text accessibilityRole="alert" style={styles.floatingError}>{error}</Text>}
    <CreateRideModal visible={editDialog} ride={ride ?? undefined} onClose={() => setEditDialog(false)} onOpen={() => setEditDialog(true)} onCreated={setRide} onUpdated={(updatedRide) => { setRide(updatedRide); setEditDialog(false); }} />
    {ride && userId && <AssignRideAdminModal visible={assignAdminDialog} ride={ride} friends={friendships} admins={admins} assignedBy={userId} onClose={() => setAssignAdminDialog(false)} onAssigned={(friend) => {
      setAdmins((current) => current.some((admin) => admin.userId === friend.otherUserId)
        ? current
        : [...current, { rideId: ride.id, userId: friend.otherUserId, name: friend.name, role: "admin" }]);
      setParticipants((current) => {
        const existing = current.find((person) => person.userId === friend.otherUserId);
        return existing
          ? current.map((person) => person.userId === friend.otherUserId ? { ...person, role: "admin" } : person)
          : [...current, { userId: friend.otherUserId, displayName: friend.name, avatarPath: friend.avatarPath, role: "admin", vehicleType: null }];
      });
    }} />}
    {ride && userId && inviteUsersDialog && <InviteRideUsersModal ride={ride} userId={userId} friends={friendships} participants={participants} conversations={directConversations} onClose={() => setInviteUsersDialog(false)} />}
    {ride && <Modal transparent visible={requestDialog} animationType="fade" onRequestClose={() => setRequestDialog(false)}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalPanel}>
          <Text style={styles.modalTitle}>Choose how you’ll join</Text>
          {ride.allowedVehicleTypes.length > 1 && <>
            <Text style={styles.modalMessage}>{requestMode === "ride_share" ? "Vehicle type is set by the selected shared seat." : "Bringing your own vehicle?"}</Text>
            <View style={styles.choiceRow}>{ride.allowedVehicleTypes.map((type) => <ChoiceButton key={type} selected={requestVehicleType === type} disabled={requestMode === "ride_share"} label={vehicleLabel(type)} onPress={() => setRequestVehicleType(type)} />)}</View>
          </>}
          <Text style={styles.modalMessage}>Your ride option</Text>
          <View style={styles.choiceRow}>
            <ChoiceButton selected={requestMode === "own_vehicle"} label="My vehicle" onPress={() => setRequestMode("own_vehicle")} />
            <ChoiceButton selected={requestMode === "ride_share"} label="Share a seat" onPress={() => setRequestMode("ride_share")} />
          </View>
          {requestMode === "ride_share" ? shareOffers.filter((offer) => offer.providerId !== userId).length
            ? <View style={styles.optionList}>{shareOffers.filter((offer) => offer.providerId !== userId).map((offer) => {
              const selected = requestProviderId === offer.providerId;
              const unavailable = offer.remainingSeats <= 0;
              return <Pressable key={offer.providerId} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: unavailable }} disabled={unavailable} onPress={() => {
                setRequestProviderId(offer.providerId);
                setRequestVehicleType(offer.vehicleType);
              }} style={[styles.shareOption, selected && styles.shareOptionSelected, unavailable && styles.shareOptionDisabled]}>
                <View style={styles.optionCopy}>
                  <Text style={styles.optionTitle}>
                    {offer.providerId !== userId
                      ? <Text onPress={() => router.push({ pathname: "/users/[id]", params: { id: offer.providerId } })} style={styles.inlineLink}>{offer.providerName}</Text>
                      : offer.providerName}
                    {` · ${vehicleLabel(offer.vehicleType)}`}
                  </Text>
                  <Text style={styles.optionSubtitle}>{offer.remainingSeats} seat{offer.remainingSeats === 1 ? "" : "s"} left · ₹{offer.pricePerSeat.toFixed(2)} per seat · {offer.paymentMethod.toUpperCase()}</Text>
                </View>
                {selected && <Check color={colors.forest} size={16} />}
              </Pressable>;
            })}</View>
              : <Text style={styles.modalMessage}>No shared seats are available yet. You can request a spot with your own vehicle or check back later.</Text>
            : <Text style={styles.modalMessage}>Your vehicle must match one of the types allowed for this ride.</Text>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.modalActions}>
            <Pressable disabled={busy} onPress={() => setRequestDialog(false)} style={styles.modalCancel}><Text style={styles.modalCancelText}>Cancel</Text></Pressable>
            <Pressable disabled={busy || (requestMode === "ride_share" && !shareOffers.some((offer) => offer.providerId === requestProviderId && offer.remainingSeats > 0))} onPress={() => void submitRideRequest()} style={[styles.modalConfirm, styles.modalPrimary, busy && styles.actionBusy]}>
              {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.modalConfirmText}>Request spot</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>}
    {ride && <Modal transparent visible={offerDialog} animationType="fade" onRequestClose={() => setOfferDialog(false)}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalPanel}>
          <Text style={styles.modalTitle}>Offer shared seats</Text>
          <Text style={styles.modalMessage}>The ride’s base cost is ₹2.50/km for a 2 wheeler or ₹5/km for a 4 wheeler, plus your additional trip cost. The total is divided across the seats you offer.</Text>
          {offerVehicleTypes.length > 1 && <View style={styles.choiceRow}>{offerVehicleTypes.map((type) => <ChoiceButton key={type} selected={offerVehicleType === type} label={vehicleLabel(type)} onPress={() => {
            setOfferVehicleType(type);
            const max = seatLimitForVehicle(type);
            setOfferSeats((current) => clampSeatCount(current, Math.min(bookedOfferSeats, max), max));
          }} />)}</View>}
          <Text style={styles.optionLabel}>Seats to share (0–{maxOfferSeats})</Text>
          <View style={styles.seatCountRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Remove one shared seat" disabled={busy || Number(offerSeats) <= minOfferSeats} onPress={() => setOfferSeats((current) => clampSeatCount(Number(current) - 1, minOfferSeats, maxOfferSeats))} style={[styles.seatCountButton, (busy || Number(offerSeats) <= minOfferSeats) && styles.actionBusy]}><Minus color={colors.forest} size={16} /></Pressable>
            <TextInput value={offerSeats} onChangeText={(value) => setOfferSeats(clampSeatCount(value.replace(/\D/g, ""), minOfferSeats, maxOfferSeats))} keyboardType="number-pad" style={[styles.optionInput, styles.seatCountInput]} placeholder="0" placeholderTextColor={colors.subtle} />
            <Pressable accessibilityRole="button" accessibilityLabel="Add one shared seat" disabled={busy || Number(offerSeats) >= maxOfferSeats} onPress={() => setOfferSeats((current) => clampSeatCount(Number(current) + 1, minOfferSeats, maxOfferSeats))} style={[styles.seatCountButton, (busy || Number(offerSeats) >= maxOfferSeats) && styles.actionBusy]}><Plus color={colors.forest} size={16} /></Pressable>
          </View>
          <Text style={styles.shareHint}>{minOfferSeats > 0 ? `At least ${minOfferSeats} seats are reserved by active bookings.` : "Set to 0 to stop offering seats."}</Text>
          <Text style={styles.optionLabel}>Additional trip cost (₹)</Text>
          <TextInput value={offerCustomCost} onChangeText={(value) => setOfferCustomCost(value.replace(/[^\d.]/g, ""))} keyboardType="decimal-pad" style={styles.optionInput} placeholder="0" placeholderTextColor={colors.subtle} />
          <Text style={styles.optionLabel}>Payment type</Text>
          <View style={styles.choiceRow}>
            <ChoiceButton selected={offerPaymentMethod === "cash"} label="Cash" onPress={() => setOfferPaymentMethod("cash")} />
            <ChoiceButton selected={offerPaymentMethod === "upi"} label="UPI" onPress={() => setOfferPaymentMethod("upi")} />
          </View>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.modalActions}>
            <Pressable disabled={busy} onPress={() => setOfferDialog(false)} style={styles.modalCancel}><Text style={styles.modalCancelText}>Cancel</Text></Pressable>
            <Pressable disabled={busy} onPress={() => void submitShareOffer()} style={[styles.modalConfirm, styles.modalPrimary, busy && styles.actionBusy]}>
              {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.modalConfirmText}>Save seats</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>}
    <ConfirmModal visible={!!removeTarget} title={removeTarget?.role === "admin" ? "Remove co-admin?" : "Remove rider?"} message={removeTarget?.role === "admin" ? `${removeTarget.name} will lose co-admin privileges and ride-chat access unless they are also an approved rider.` : `${removeTarget?.name ?? "This rider"} will be removed from the ride and its chat.`} confirmText={removeTarget?.role === "admin" ? "Remove co-admin" : "Remove rider"} cancelText="Cancel" busy={busy} onClose={() => { if (!busy) setRemoveTarget(null); }} onConfirm={() => void confirmRemoveParticipant()} />
    <ConfirmModal visible={cancelDialog} title="Cancel this ride?" message="The ride will be marked cancelled for everyone and move out of Active." confirmText="Cancel ride" busy={busy} onClose={() => setCancelDialog(false)} onConfirm={confirmCancel} />
    <ConfirmModal visible={leaveDialog} title="Leave this ride?" message={bookedOfferSeats > 0 ? "You are sharing seats on this ride. Leaving will cancel your seat offer and put your shared-seat riders on hold so they can select another open seat or leave." : "You’ll be removed from the ride and its chat."} confirmText="Leave ride" busy={busy} onClose={() => setLeaveDialog(false)} onConfirm={confirmLeave} />
    <ConfirmModal visible={startDialog} title="Start this ride?" message="Starting the ride makes live locations from sharing ride members visible to the whole ride and closes pending join requests." confirmText="Start ride" tone="primary" busy={busy} onClose={() => setStartDialog(false)} onConfirm={confirmStart} />
    <ConfirmModal visible={endDialog} title="End this ride?" message="This ends the ride for everyone and stops its live rider map. All shared-seat payments must be confirmed by their providers first." confirmText="End ride" busy={busy} onClose={() => setEndDialog(false)} onConfirm={confirmEnd} />
  </View>;
}

function vehicleLabel(type: RideVehicleType): string {
  return type === "two_wheeler" ? "2 wheeler" : "4 wheeler";
}

function seatLimitForVehicle(type: RideVehicleType): number {
  return type === "two_wheeler" ? 1 : 4;
}

function clampSeatCount(value: string | number, min: number, max: number): string {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return String(min);
  return String(Math.max(min, Math.min(max, Math.trunc(parsed))));
}

function ChoiceButton({ selected, label, onPress, disabled = false }: { selected: boolean; label: string; onPress: () => void; disabled?: boolean }) {
  const highlighted = selected && !disabled;
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress} style={[styles.choiceButton, highlighted && styles.choiceButtonSelected, disabled && styles.choiceButtonDisabled]}>
    {label === "2 wheeler" ? <Bike color={highlighted ? colors.forest : colors.muted} size={15} />
      : label === "4 wheeler" ? <Car color={highlighted ? colors.forest : colors.muted} size={15} /> : null}
    <Text style={[styles.choiceText, disabled && styles.choiceTextDisabled]}>{label}</Text>
    {highlighted && <Check color={colors.forest} size={13} />}
  </Pressable>;
}

function SharedSeatsPanel({
  canOffer,
  active,
  currentUserId,
  offers,
  yourSeat,
  payments,
  confirmations,
  onOfferSeats,
  onOpenUser,
  onConfirmPayment,
  busy,
}: {
  canOffer: boolean;
  active: boolean;
  currentUserId: string | null;
  offers: RideShareOfferData[];
  yourSeat: YourSharedSeatData | null;
  payments: RideSharePaymentData[];
  confirmations: RideShareConfirmationData[];
  onOfferSeats: () => void;
  onOpenUser: (userId: string) => void;
  onConfirmPayment: (bookingId: string) => void;
  busy: boolean;
}) {
  return <View style={styles.sharePanel}>
    <View style={styles.shareSectionHeader}>
      <View>
        <Text style={styles.sectionTitle}>Available shared seats</Text>
        <Text style={styles.shareHint}>Seat price = (vehicle rate × route km + provider’s added cost) ÷ offered seats.</Text>
      </View>
    </View>
    <Pressable accessibilityRole="button" disabled={busy || !canOffer || !active || !!yourSeat} onPress={onOfferSeats} style={[styles.offerButton, (busy || !canOffer || !active || yourSeat) && styles.offerButtonDisabled]}>
      <Text style={[styles.secondaryText, (busy || !canOffer || !active || yourSeat) && styles.offerButtonTextDisabled]}>{yourSeat ? "You’re travelling in a shared seat" : canOffer ? "Offer seats" : active ? "Available after approval" : "Sharing closed"}</Text>
    </Pressable>
    {offers.length ? <View style={styles.shareList}>{offers.map((offer) => <View key={offer.providerId} style={styles.shareCard}>
      <View style={styles.shareCardMain}>
        <Text style={styles.optionTitle}>
          {offer.providerId !== currentUserId
            ? <Text onPress={() => onOpenUser(offer.providerId)} style={styles.inlineLink}>{offer.providerName}</Text>
            : offer.providerName}
          {offer.providerId === currentUserId ? " · You" : ""} · {vehicleLabel(offer.vehicleType)}
        </Text>
        <Text style={styles.optionSubtitle}>{offer.remainingSeats} of {offer.offeredSeats} seats left · ₹{offer.pricePerSeat.toFixed(2)} per seat</Text>
        <Text style={styles.optionSubtitle}>Payment: {offer.paymentMethod.toUpperCase()}</Text>
      </View>
    </View>)}</View> : <Text style={styles.emptyShareText}>No one has offered shared seats yet.</Text>}
    {yourSeat && <>
      <Text style={styles.sectionTitle}>Your seat</Text>
      <View style={styles.shareCard}>
        <View style={styles.shareCardMain}>
          <Text style={styles.optionTitle}>
            {"Shared with "}
            {yourSeat.providerId !== currentUserId
              ? <Text onPress={() => onOpenUser(yourSeat.providerId)} style={styles.inlineLink}>{yourSeat.providerName}</Text>
              : yourSeat.providerName}
          </Text>
          <Text style={styles.optionSubtitle}>{yourSeat.vehicleType ? vehicleLabel(yourSeat.vehicleType) : "Shared vehicle"}</Text>
          {(yourSeat.pricePerSeat !== null || yourSeat.paymentMethod) && <Text style={styles.optionSubtitle}>
            {yourSeat.pricePerSeat !== null ? `₹${yourSeat.pricePerSeat.toFixed(2)} per seat` : ""}
            {yourSeat.pricePerSeat !== null && yourSeat.paymentMethod ? " · " : ""}
            {yourSeat.paymentMethod?.toUpperCase() ?? ""}
          </Text>}
        </View>
      </View>
    </>}
    {confirmations.length > 0 && <>
      <Text style={styles.sectionTitle}>Payments to confirm</Text>
      <View style={styles.shareList}>{confirmations.map((confirmation) => <View key={confirmation.bookingId} style={styles.shareCard}>
        <View style={styles.shareCardMain}>
          <Text style={styles.optionTitle}>
            {confirmation.passengerId && confirmation.passengerId !== currentUserId
              ? <Text onPress={() => onOpenUser(confirmation.passengerId)} style={styles.inlineLink}>{confirmation.passengerName}</Text>
              : confirmation.passengerName}
            {` · ₹${confirmation.fareAmount.toFixed(2)}`}
          </Text>
          <Text style={styles.optionSubtitle}>{vehicleLabel(confirmation.vehicleType)} · {confirmation.paymentMethod.toUpperCase()}</Text>
        </View>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => onConfirmPayment(confirmation.bookingId)} style={styles.confirmPaymentButton}>
          {busy ? <ActivityIndicator size="small" color={colors.surface} /> : <Text style={styles.confirmPaymentText}>Confirm received</Text>}
        </Pressable>
      </View>)}</View>
    </>}
    {payments.length > 0 && <>
      <Text style={[styles.sectionTitle, styles.paymentHeading]}>Ride-share payments</Text>
      <View style={styles.shareList}>{payments.map((payment) => {
        const canConfirm = payment.providerId === currentUserId && payment.paymentStatus === "pending";
        return <View key={payment.bookingId} style={styles.shareCard}>
          <View style={styles.shareCardMain}>
            <Text style={styles.optionTitle}>
              {payment.passengerId !== currentUserId
                ? <Text onPress={() => onOpenUser(payment.passengerId)} style={styles.inlineLink}>{payment.passengerName}</Text>
                : payment.passengerName}
              {` · ₹${payment.fareAmount.toFixed(2)}`}
            </Text>
            <Text style={styles.optionSubtitle}>{vehicleLabel(payment.vehicleType)} · {payment.paymentMethod.toUpperCase()} · {payment.paymentStatus === "confirmed" ? "Payment confirmed" : "Awaiting provider confirmation"}</Text>
          </View>
          {canConfirm && <Pressable accessibilityRole="button" disabled={busy} onPress={() => onConfirmPayment(payment.bookingId)} style={styles.confirmPaymentButton}>
            {busy ? <ActivityIndicator size="small" color={colors.surface} /> : <Text style={styles.confirmPaymentText}>Confirm received</Text>}
          </Pressable>}
        </View>;
      })}</View>
    </>}
    {canOffer && <Text style={styles.shareHint}>After receiving cash or UPI, the seat provider confirms payment here. The ride can only be ended after all share payments are confirmed.</Text>}
  </View>;
}

function ConfirmModal({ visible, title, message, confirmText, cancelText = "Keep ride", tone = "danger", busy, onClose, onConfirm }: { visible: boolean; title: string; message: string; confirmText: string; cancelText?: string; tone?: "primary" | "danger"; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  return <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}><View style={styles.modalBackdrop}><View style={styles.modalPanel}><Text style={styles.modalTitle}>{title}</Text><Text style={styles.modalMessage}>{message}</Text><View style={styles.modalActions}><Pressable disabled={busy} onPress={onClose} style={styles.modalCancel}><Text style={styles.modalCancelText}>{cancelText}</Text></Pressable><Pressable disabled={busy} onPress={onConfirm} style={[styles.modalConfirm, tone === "primary" && styles.modalPrimary]}>{busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.modalConfirmText}>{confirmText}</Text>}</Pressable></View></View></View></Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  header: { minHeight: 54, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.paper },
  back: { width: 30, height: 40, justifyContent: "center" }, headerTitle: { color: colors.ink, fontSize: 12, fontWeight: "800" }, headerAction: { width: 34, height: 34, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen },
  content: { paddingBottom: 32 }, hero: { paddingHorizontal: 20, paddingTop: 15, paddingBottom: 19 }, bannerPressable: { width: "100%", height: 170, marginBottom: 15, overflow: "hidden", borderRadius: 20 }, banner: { width: "100%", height: "100%", resizeMode: "cover" }, status: { color: colors.leaf, fontSize: 8, fontWeight: "800" }, title: { marginTop: 7, color: colors.ink, fontFamily: "Georgia", fontSize: 28 }, route: { marginTop: 5, color: colors.muted, fontSize: 11 }, meta: { marginTop: 13, flexDirection: "row", alignItems: "center", gap: 7 }, metaText: { color: colors.ink, fontSize: 9 },
  tabs: { marginHorizontal: 16, marginBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.line }, tabRow: { flexDirection: "row", gap: 20 }, tab: { paddingBottom: 9 }, activeTab: { borderBottomWidth: 2, borderBottomColor: colors.forest }, tabText: { color: colors.muted, fontSize: 9, fontWeight: "600" }, activeTabText: { color: colors.forest, fontWeight: "800" },
  panel: { marginHorizontal: 16, padding: 15, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface }, sectionTitle: { color: colors.ink, fontSize: 12, fontWeight: "800" }, description: { marginTop: 8, color: colors.muted, fontSize: 9, lineHeight: 15 }, detailRow: { minHeight: 36, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, detailLabel: { color: colors.muted, fontSize: 9 }, detailValue: { color: colors.ink, fontSize: 9, fontWeight: "700" },
  routeMapTitle: { marginTop: 12, marginBottom: 8, color: colors.ink, fontSize: 10, fontWeight: "800" }, routeMap: { height: 210, borderRadius: 16 }, routeMapLoading: { height: 170, alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 16, backgroundColor: colors.paleGreen }, routeMapLoadingText: { color: colors.muted, fontSize: 9 }, routeMapError: { padding: 12, color: colors.danger, fontSize: 9, lineHeight: 14, borderRadius: 16, backgroundColor: "#FBF1EB" },
  list: { marginHorizontal: 16, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.surface }, personRow: { minHeight: 61, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: "row", alignItems: "center", gap: 8 }, personLink: { flex: 1, flexDirection: "row", alignItems: "center", gap: 9 }, personCopy: { flex: 1, gap: 3 }, personName: { color: colors.ink, fontSize: 10, fontWeight: "700" }, inlineLink: { color: colors.forest }, personRole: { color: colors.muted, fontSize: 8 }, friendState: { color: colors.leaf, fontSize: 8, fontWeight: "700" }, memberActions: { flexDirection: "row", alignItems: "center", gap: 6 }, smallAction: { minHeight: 29, paddingHorizontal: 8, borderRadius: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 5, backgroundColor: colors.paleGreen }, smallActionText: { color: colors.forest, fontSize: 8, fontWeight: "700" }, removeAction: { paddingHorizontal: 6, backgroundColor: "#FBF1EB" }, removeText: { color: colors.danger }, actionBusy: { opacity: 0.65 }, approveAction: { width: 30, height: 30, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen }, declineAction: { width: 30, height: 30, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#FBF1EB" },
  primaryButton: { minHeight: 40, marginTop: 12, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest }, primaryText: { color: colors.surface, fontSize: 9, fontWeight: "700" }, chatButton: { minHeight: 40, marginTop: 9, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: colors.forest }, secondaryButton: { minHeight: 38, marginTop: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 14, alignItems: "center", justifyContent: "center" }, editButton: { flexDirection: "row", gap: 7 }, secondaryText: { color: colors.forest, fontSize: 9, fontWeight: "700" }, dangerButton: { minHeight: 38, marginTop: 12, borderWidth: 1, borderColor: "#EBD6CF", borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#FBF1EB" }, dangerText: { color: colors.danger, fontSize: 9, fontWeight: "700" }, error: { marginTop: 9, color: colors.danger, fontSize: 8 }, floatingError: { marginHorizontal: 16, marginBottom: 6, color: colors.danger, fontSize: 8 }, loader: { marginVertical: 26 },
  modalBackdrop: { flex: 1, padding: 20, justifyContent: "center", backgroundColor: "#13251F99" }, modalPanel: { padding: 17, borderRadius: 20, backgroundColor: colors.surface }, modalTitle: { color: colors.ink, fontFamily: "Georgia", fontSize: 20 }, modalMessage: { marginTop: 8, color: colors.muted, fontSize: 9, lineHeight: 14 }, modalActions: { marginTop: 16, flexDirection: "row", justifyContent: "flex-end", gap: 8 }, modalCancel: { minHeight: 36, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 14, justifyContent: "center" }, modalCancelText: { color: colors.ink, fontSize: 9 }, modalConfirm: { minWidth: 86, minHeight: 36, paddingHorizontal: 12, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.danger }, modalPrimary: { backgroundColor: colors.forest }, modalConfirmText: { color: colors.surface, fontSize: 9, fontWeight: "700" },
  sharePanel: { marginHorizontal: 16, gap: 12 }, shareSectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }, shareHint: { marginTop: 5, color: colors.muted, fontSize: 8, lineHeight: 12 }, offerButton: { minHeight: 32, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 12, justifyContent: "center" }, offerButtonDisabled: { opacity: 0.48, backgroundColor: colors.line }, offerButtonTextDisabled: { color: colors.muted }, shareList: { gap: 8 }, shareCard: { minHeight: 60, padding: 12, borderWidth: 1, borderColor: colors.line, borderRadius: 15, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.surface }, shareCardMain: { flex: 1, gap: 4 }, optionTitle: { color: colors.ink, fontSize: 9, fontWeight: "800" }, optionSubtitle: { color: colors.muted, fontSize: 8 }, emptyShareText: { padding: 15, color: colors.muted, fontSize: 9, borderRadius: 14, backgroundColor: colors.surface }, paymentHeading: { marginTop: 7 }, confirmPaymentButton: { minHeight: 32, paddingHorizontal: 8, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colors.forest }, confirmPaymentText: { color: colors.surface, fontSize: 8, fontWeight: "700" },
  choiceRow: { flexDirection: "row", gap: 7, marginTop: 9 }, choiceButton: { minHeight: 36, flex: 1, paddingHorizontal: 7, borderWidth: 1, borderColor: colors.line, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: colors.surface }, choiceButtonSelected: { borderColor: colors.forest, backgroundColor: colors.paleGreen }, choiceButtonDisabled: { opacity: 0.5 }, choiceText: { color: colors.ink, fontSize: 8, fontWeight: "700" }, choiceTextDisabled: { color: colors.muted }, optionList: { marginTop: 10, gap: 7 }, shareOption: { minHeight: 55, padding: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 13, flexDirection: "row", alignItems: "center", gap: 8 }, shareOptionSelected: { borderColor: colors.forest, backgroundColor: colors.paleGreen }, shareOptionDisabled: { opacity: 0.45 }, optionCopy: { flex: 1, gap: 4 }, optionLabel: { marginTop: 10, color: colors.ink, fontSize: 8, fontWeight: "700" }, optionInput: { minHeight: 38, marginTop: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 12, color: colors.ink, fontSize: 10, backgroundColor: colors.surface }, seatCountRow: { flexDirection: "row", alignItems: "center", gap: 8 }, seatCountButton: { width: 40, height: 40, borderWidth: 1, borderColor: colors.line, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.paleGreen }, seatCountInput: { flex: 1, marginTop: 5, textAlign: "center" },
  holdCard: { marginTop: 12, padding: 13, borderWidth: 1, borderColor: "#E8D5A8", borderRadius: 16, backgroundColor: "#FDF8EC" }, holdTitle: { color: colors.ink, fontSize: 11, fontWeight: "800" }, holdMessage: { marginTop: 6, color: colors.muted, fontSize: 9, lineHeight: 14 },

});