import { WorkingPanel } from "@/components/Working";

// Shown at once when a link here is clicked, until the page itself is ready.
export default function Loading() {
  return <div className="grid min-h-dvh place-items-center bg-white"><WorkingPanel label="Building the company snapshot" light /></div>;
}
