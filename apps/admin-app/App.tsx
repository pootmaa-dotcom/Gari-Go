import { ScrollView, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { AppCard } from "@gari-go/ui-mobile";

export default function App() {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#f1f5f9" }}>
      <StatusBar style="dark" />
      <View style={{ padding: 20, gap: 12 }}>
        <Text style={{ fontSize: 24, fontWeight: "800" }}>Gari Go Admin</Text>
        <AppCard>
          <Text>Platform oversight: merchants, settlements, audit.</Text>
        </AppCard>
      </View>
    </ScrollView>
  );
}
