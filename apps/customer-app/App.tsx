import { useEffect, useState } from "react";
import { FlatList, SafeAreaView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { AppCard, AppPrice } from "@gari-go/ui-mobile";
import { ApiClient } from "@gari-go/shared";

const api = new ApiClient({ baseUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000/api/v1" });

interface Merchant {
  id: string;
  nameAr: string;
  nameEn: string;
  deliveryFeeMinor: number;
}

export default function App() {
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ merchants: Merchant[] }>("/catalog/merchants", { governorate: 19 })
      .then((data) => setMerchants(data.merchants))
      .catch(() => setError("تعذر تحميل المتاجر"));
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fbf7f0" }}>
      <StatusBar style="dark" />
      <View style={{ padding: 20 }}>
        <Text style={{ fontSize: 26, fontWeight: "800", color: "#0f172a" }}>جاري جو</Text>
        <Text style={{ color: "#64748b", marginTop: 4 }}>اطلب من محلات سوهاج</Text>
        {error ? <Text style={{ color: "#dc2626", marginTop: 12 }}>{error}</Text> : null}
      </View>
      <FlatList
        contentContainerStyle={{ padding: 20, gap: 12 }}
        data={merchants}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <AppCard>
            <Text style={{ fontSize: 17, fontWeight: "700" }}>{item.nameAr}</Text>
            <Text style={{ color: "#64748b", marginBottom: 8 }}>{item.nameEn}</Text>
            <AppPrice minor={item.deliveryFeeMinor} />
          </AppCard>
        )}
      />
    </SafeAreaView>
  );
}
