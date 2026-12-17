import { useEffect, useState } from "react";
import { FlatList, SafeAreaView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { AppCard, AppPrice } from "@gari-go/ui-mobile";

/**
 * The merchant app shares the merchant console's API. Phase 1 wires sign-in and
 * the order queue; this screen is the placeholder that proves the app builds and
 * talks to the same backend as the website.
 */
export default function App() {
  const [note] = useState("سجّل الدخول لعرض طلبات اليوم");
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f1f5f9" }}>
      <StatusBar style="dark" />
      <View style={{ padding: 20 }}>
        <Text style={{ fontSize: 24, fontWeight: "800" }}>لوحة التاجر</Text>
        <Text style={{ color: "#64748b", marginTop: 4 }}>{note}</Text>
      </View>
      <FlatList
        contentContainerStyle={{ padding: 20, gap: 12 }}
        data={[]}
        keyExtractor={(item: { id: string }) => item.id}
        renderItem={() => null}
        ListEmptyComponent={
          <AppCard>
            <Text style={{ fontWeight: "700" }}>لا توجد طلبات</Text>
            <AppPrice minor={0} />
          </AppCard>
        }
      />
    </SafeAreaView>
  );
}
