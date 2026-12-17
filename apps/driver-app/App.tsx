import { useState } from "react";
import { SafeAreaView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { AppButton, AppCard } from "@gari-go/ui-mobile";

/**
 * Courier app. Phase 1: today's deliveries and a cash-on-delivery confirmation.
 * The cash figure is what the courier hands back at the end of the shift, so it
 * is shown in large text and never editable here.
 */
export default function App() {
  const [onShift, setOnShift] = useState(false);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fbf7f0" }}>
      <StatusBar style="dark" />
      <View style={{ padding: 20, gap: 16 }}>
        <Text style={{ fontSize: 24, fontWeight: "800" }}>جاري جو — المندوب</Text>
        <AppCard>
          <Text style={{ color: "#64748b" }}>الحالة</Text>
          <Text style={{ fontSize: 18, fontWeight: "700", marginBottom: 12 }}>
            {onShift ? "في الشيفت" : "خارج الشيفت"}
          </Text>
          <AppButton
            label={onShift ? "إنهاء الشيفت" : "بدء الشيفت"}
            variant={onShift ? "secondary" : "primary"}
            onPress={() => setOnShift((v) => !v)}
          />
        </AppCard>
        <AppCard>
          <Text style={{ color: "#64748b" }}>كاش معاك</Text>
          <Text style={{ fontSize: 28, fontWeight: "800" }}>0.00 ج.م</Text>
        </AppCard>
      </View>
    </SafeAreaView>
  );
}
