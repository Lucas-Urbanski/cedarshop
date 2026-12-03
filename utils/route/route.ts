import { httpsCallable } from "firebase/functions";
import { functions } from "@/utils/firebase";
import type { DeliveryRouteRequest } from "@/utils/types/types";

export async function updateDeliveryRoute(input: DeliveryRouteRequest) {
  const updateRoute = httpsCallable<
    DeliveryRouteRequest,
    { success: boolean }
  >(functions, "updateDeliveryRoute");
  return updateRoute(input);
}
