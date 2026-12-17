import type { ReactNode } from "react";
import { View } from "react-native";

export function AppCard({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 18,
        padding: 16,
        borderWidth: 1,
        borderColor: "#f1f5f9",
      }}
    >
      {children}
    </View>
  );
}
