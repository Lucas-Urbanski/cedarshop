import { httpsCallable } from "firebase/functions";
import { functions } from "@/utils/firebase";

interface DeliveryRouteRequest {
  deliveryId: string;
  origin: { lng: number; lat: number };
}

export async function updateDeliveryRoute(input: DeliveryRouteRequest) {
  const updateRoute = httpsCallable<
    DeliveryRouteRequest,
    { success: boolean }
  >(functions, "updateDeliveryRoute");
  return updateRoute(input);
}
