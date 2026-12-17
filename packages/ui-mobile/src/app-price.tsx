import { Text } from "react-native";
import { formatEGPAr } from "@gari-go/shared";

export function AppPrice({ minor }: { minor: number }) {
  return <Text style={{ fontWeight: "700", fontSize: 16, color: "#0f172a" }}>{formatEGPAr(minor)}</Text>;
}
