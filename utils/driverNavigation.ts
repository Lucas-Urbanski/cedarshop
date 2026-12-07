/**
 * Google Maps link that starts driving directions from the driver's current
 * location to a stop. On phones it opens the Google Maps app straight into
 * turn-by-turn navigation; on desktop it shows the route.
 */
export function navigationUrl(address: string, city: string): string {
  const destination = [address, city]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
  const params = new URLSearchParams({
    api: "1",
    destination,
    travelmode: "driving",
    dir_action: "navigate",
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
