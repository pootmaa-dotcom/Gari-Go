import { Pressable, Text } from "react-native";

export function AppButton({
  label,
  onPress,
  variant = "primary",
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  disabled?: boolean;
}) {
  const background = variant === "primary" ? "#1f6fe0" : "#ffffff";
  const color = variant === "primary" ? "#ffffff" : "#0f172a";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        backgroundColor: disabled ? "#cbd5e1" : background,
        borderColor: "#cbd5e1",
        borderWidth: variant === "secondary" ? 1 : 0,
        paddingVertical: 14,
        paddingHorizontal: 20,
        borderRadius: 14,
        alignItems: "center",
      }}
    >
      <Text style={{ color, fontWeight: "700", fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}
