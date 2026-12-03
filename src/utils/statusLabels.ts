import { DispatchJob } from "../types";

export const WAYBILL_STATUS_LABELS: Record<DispatchJob["deliveryStatus"], string> = {
  Draft: "Draft",
  Pending: "Pending",
  Dispatched: "Pending",
  "Port Queueing": "Pending",
  "Onboard RoRo": "Pending",
  "In Transit": "Pending",
  "Returning / En Route Garage": "Pending",
  Delivered: "Completed",
  Cancelled: "Cancelled",
};

export function getWaybillStatusLabel(status?: string): string {
  if (!status) return "Pending";
  return WAYBILL_STATUS_LABELS[status as DispatchJob["deliveryStatus"]] || status;
}
