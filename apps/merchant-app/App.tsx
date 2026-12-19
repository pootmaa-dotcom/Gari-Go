import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";

/**
 * The seller app. Every number it shows comes from the API, which prices with the
 * same shared function the website and the invoice use. Nothing is computed here:
 * a second pricing path in the client is a second answer to the same question,
 * and the two drift.
 */

type Session = { accessToken: string; merchantId: string; name: string };
type Tab = "orders" | "products" | "pricing" | "documents";

const STATUS_AR: Record<string, string> = {
  AWAITING_MERCHANT: "طلب جديد",
  CONFIRMED: "مقبول",
  PREPARING: "قيد التحضير",
  READY_FOR_PICKUP: "جاهز للمندوب",
  OUT_FOR_DELIVERY: "في الطريق",
  DELIVERED: "تم التسليم",
  CANCELLED_BY_CUSTOMER: "ألغاه الزبون",
  CANCELLED_BY_MERCHANT: "مرفوض",
  CANCELLED_BY_PLATFORM: "ملغي",
  REFUNDED: "مسترجع",
};

const NEXT_STEP: Record<string, { label: string; next: string }> = {
  AWAITING_MERCHANT: { label: "قبول الطلب", next: "CONFIRMED" },
  CONFIRMED: { label: "ابدأ التحضير", next: "PREPARING" },
  PREPARING: { label: "جاهز للمندوب", next: "READY_FOR_PICKUP" },
  READY_FOR_PICKUP: { label: "خرج مع المندوب", next: "OUT_FOR_DELIVERY" },
  OUT_FOR_DELIVERY: { label: "تم التسليم", next: "DELIVERED" },
};

const KIND_AR: Record<string, string> = {
  PLATFORM_COMMISSION: "عمولة المنصة",
  SERVICE_FEE: "رسوم خدمة",
  PAYMENT_FEE: "رسوم الدفع الإلكتروني",
  DELIVERY: "التوصيل",
  TAX: "ضريبة",
};

const DOC_STATUS_AR: Record<string, string> = {
  MISSING: "لم يُرسل",
  PENDING: "قيد المراجعة",
  APPROVED: "مقبول",
  REJECTED: "مرفوض",
};

function money(minor: number): string {
  // Display only: the amount was computed by the server.
  return `${(minor / 100).toFixed(2)} ج.م`;
}

export default function App() {
  // A phone cannot reach localhost. The address comes from app.json -> extra.apiUrl
  // (set per build), and stays editable on the sign-in screen so a tester can
  // point a build at a staging server without a rebuild.
  const configuredUrl =
    (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? "http://localhost:4000/api/v1";
  const [apiUrl, setApiUrl] = useState(configuredUrl);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [tab, setTab] = useState<Tab>("orders");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Set when the password was chosen by someone else (support, an admin). The
  // API returns a change ticket instead of a session, and the person must pick
  // their own password before anything else works.
  const [changeToken, setChangeToken] = useState<string | null>(null);
  const [nextPassword, setNextPassword] = useState("");

  const call = useCallback(
    async <T,>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> => {
      if (!session) throw new Error("not signed in");
      const res = await fetch(`${apiUrl}${path}`, {
        method: options.method ?? "GET",
        headers: {
          accept: "application/json",
          authorization: `Bearer ${session.accessToken}`,
          "x-merchant-id": session.merchantId,
          ...(options.body ? { "content-type": "application/json" } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const text = await res.text();
      const body = text ? JSON.parse(text) : null;
      if (!res.ok) throw new Error(body?.message ?? `HTTP ${res.status}`);
      return body as T;
    },
    [apiUrl, session],
  );

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.message ?? "تعذر تسجيل الدخول");
      if (body?.mustChangePassword) {
        setChangeToken(String(body.changeToken));
        return;
      }
      const merchantId = body?.user?.merchantIds?.[0];
      if (!merchantId) throw new Error("هذا الحساب ليس حساب تاجر");
      setSession({ accessToken: body.accessToken, merchantId, name: body.user.fullName });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تسجيل الدخول");
    } finally {
      setBusy(false);
    }
  }

  async function chooseNewPassword() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/auth/password/forced`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ changeToken, newPassword: nextPassword }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.message ?? "تعذر تغيير كلمة السر");
      const merchantId = body?.user?.merchantIds?.[0];
      if (!merchantId) throw new Error("هذا الحساب ليس حساب تاجر");
      setSession({ accessToken: body.accessToken, merchantId, name: body.user.fullName });
      setChangeToken(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تغيير كلمة السر");
    } finally {
      setBusy(false);
    }
  }

  if (!session && changeToken) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f1f5f9" }}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }}>
          <Text style={{ fontSize: 22, fontWeight: "900", textAlign: "right" }}>اختر كلمة سر جديدة</Text>
          <Text style={{ color: "#64748b", textAlign: "right" }}>
            كلمة السر التي عيّنها لك الدعم مؤقتة. اختر كلمة سر خاصة بك للمتابعة.
          </Text>
          <Text style={label}>كلمة السر الجديدة</Text>
          <TextInput value={nextPassword} onChangeText={setNextPassword} secureTextEntry style={input} />
          {error ? <Text style={{ color: "#dc2626", fontWeight: "700" }}>{error}</Text> : null}
          <Pressable onPress={chooseNewPassword} disabled={busy || nextPassword.length < 8} style={[button, (busy || nextPassword.length < 8) && { opacity: 0.5 }]}>
            <Text style={buttonText}>{busy ? "…" : "حفظ ومتابعة"}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f1f5f9" }}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }}>
          <Text style={{ fontSize: 26, fontWeight: "900", textAlign: "right" }}>لوحة التاجر</Text>
          <Text style={{ color: "#64748b", textAlign: "right" }}>سجّل الدخول بحساب المتجر</Text>

          <Text style={label}>عنوان الخدمة</Text>
          <TextInput value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" style={input} />

          <Text style={label}>رقم الموبايل</Text>
          <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={input} />

          <Text style={label}>كلمة السر</Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry style={input} />

          {error ? <Text style={{ color: "#dc2626", fontWeight: "700" }}>{error}</Text> : null}

          <Pressable onPress={signIn} disabled={busy} style={[button, busy && { opacity: 0.5 }]}>
            <Text style={buttonText}>{busy ? "…" : "دخول"}</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f1f5f9" }}>
      <StatusBar style="light" />
      <View style={{ backgroundColor: "#ea580c", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 }}>
        <Text style={{ color: "#fff", fontSize: 18, fontWeight: "900", textAlign: "right" }}>{session.name}</Text>
        <Text style={{ color: "#ffedd5", fontSize: 11, textAlign: "right" }}>لوحة التاجر</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ backgroundColor: "#fff", maxHeight: 52 }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8 }}>
          {(
            [
              ["orders", "الطلبات"],
              ["products", "المنتجات"],
              ["pricing", "معاينة السعر"],
              ["documents", "أوراق المتجر"],
            ] as Array<[Tab, string]>
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: tab === key ? "#ea580c" : "#f1f5f9",
              }}
            >
              <Text style={{ color: tab === key ? "#fff" : "#334155", fontSize: 12, fontWeight: "700" }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <ScrollView contentContainerStyle={{ padding: 12, gap: 10 }}>
        {tab === "orders" ? <OrdersTab call={call} /> : null}
        {tab === "products" ? <ProductsTab call={call} /> : null}
        {tab === "pricing" ? <PricingTab call={call} /> : null}
        {tab === "documents" ? <DocumentsTab call={call} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type Call = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;

function OrdersTab({ call }: { call: Call }) {
  const [orders, setOrders] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    void call<Array<Record<string, any>>>("/merchant/orders")
      .then(setOrders)
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [call]);
  useEffect(load, [load]);

  async function move(id: string, status: string) {
    await call(`/merchant/orders/${id}/status`, { method: "PATCH", body: { status } });
    load();
  }

  if (loading) return <ActivityIndicator />;
  if (orders.length === 0) return <Text style={muted}>لا توجد طلبات اليوم</Text>;

  return (
    <View style={{ gap: 10 }}>
      {orders.map((order) => {
        const step = NEXT_STEP[order.status];
        return (
          <View key={order.id} style={card}>
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>
              <Text style={{ fontWeight: "900" }}>{order.code}</Text>
              <Text style={{ color: "#ea580c", fontSize: 11, fontWeight: "800" }}>
                {STATUS_AR[order.status] ?? order.status}
              </Text>
            </View>
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", marginTop: 6 }}>
              <Text style={muted}>{money(order.totalMinor)}</Text>
              <Text style={muted}>صافي لك {money(order.merchantNetMinor)}</Text>
            </View>
            {step ? (
              <Pressable onPress={() => move(order.id, step.next)} style={[button, { marginTop: 8, height: 38 }]}>
                <Text style={buttonText}>{step.label}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function ProductsTab({ call }: { call: Call }) {
  const [products, setProducts] = useState<Array<Record<string, any>>>([]);
  useEffect(() => {
    void call<Array<Record<string, any>>>("/merchant/products")
      .then(setProducts)
      .catch(() => setProducts([]));
  }, [call]);

  return (
    <View style={{ gap: 8 }}>
      {products.length === 0 ? <Text style={muted}>لا توجد منتجات</Text> : null}
      {products.map((product) => (
        <View key={product.id} style={card}>
          <Text style={{ fontWeight: "800", textAlign: "right" }}>{product.nameAr}</Text>
          <Text style={[muted, { textAlign: "right" }]}>{money(product.priceMinor)}</Text>
        </View>
      ))}
    </View>
  );
}

function PricingTab({ call }: { call: Call }) {
  const [price, setPrice] = useState("150");
  const [delivery, setDelivery] = useState("15");
  const [preview, setPreview] = useState<Record<string, any> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const items = Math.round(Number(price || "0") * 100);
      const fee = Math.round(Number(delivery || "0") * 100);
      void call<Record<string, any>>(
        `/merchant/pricing-preview?itemsSubtotalMinor=${items}&deliveryFeeMinor=${fee}&paymentMethod=CASH_ON_DELIVERY`,
      )
        .then((res) => {
          setPreview(res);
          setError(null);
        })
        .catch((e) => setError(e instanceof Error ? e.message : "تعذر الحساب"));
    }, 300);
    return () => clearTimeout(timer);
  }, [call, price, delivery]);

  return (
    <View style={{ gap: 10 }}>
      <Text style={label}>سعر المنتج (ج.م)</Text>
      <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" style={input} />
      <Text style={label}>التوصيل (ج.م)</Text>
      <TextInput value={delivery} onChangeText={setDelivery} keyboardType="decimal-pad" style={input} />

      {error ? <Text style={{ color: "#dc2626" }}>{error}</Text> : null}

      {preview ? (
        <View style={card}>
          <Row label="سعر المنتج" value={money(preview.itemsSubtotalMinor)} />
          {preview.deliveryLine ? <Row label={preview.deliveryLine.labelAr} value={money(preview.deliveryLine.amountMinor)} /> : null}
          {(preview.lines ?? []).map((line: Record<string, any>) => (
            <Row key={line.kind} label={line.labelAr || KIND_AR[line.kind] || line.kind} value={money(line.amountMinor)} />
          ))}
          <Row label="إجمالي العميل" value={money(preview.customerTotalMinor)} bold />
          <Row label="صافي ما يصلك" value={money(preview.sellerNetMinor)} bold green />

          {(preview.unconfigured ?? []).length > 0 ? (
            <View style={{ marginTop: 8, backgroundColor: "#fee2e2", borderRadius: 10, padding: 8 }}>
              <Text style={{ color: "#b91c1c", fontWeight: "800", fontSize: 11 }}>غير مُعرّف في النظام الآن</Text>
              <Text style={{ color: "#b91c1c", fontSize: 11, textAlign: "right", marginTop: 2 }}>
                {(preview.unconfigured ?? []).map((kind: string) => KIND_AR[kind] ?? kind).join(" · ")}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function DocumentsTab({ call }: { call: Call }) {
  const [documents, setDocuments] = useState<Array<Record<string, any>>>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = useCallback(() => {
    void call<Array<Record<string, any>>>("/merchant/verifications")
      .then(setDocuments)
      .catch(() => setDocuments([]));
  }, [call]);
  useEffect(load, [load]);

  async function submit(field: string) {
    const value = drafts[field];
    if (!value) return;
    await call(`/merchant/verifications/${field}`, { method: "POST", body: { value } });
    setDrafts({ ...drafts, [field]: "" });
    load();
  }

  return (
    <View style={{ gap: 8 }}>
      {documents.map((document) => (
        <View key={document.field} style={card}>
          <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>
            <Text style={{ fontWeight: "800" }}>{document.labelAr}</Text>
            <Text style={{ fontSize: 11, fontWeight: "800", color: document.status === "APPROVED" ? "#15803d" : "#b91c1c" }}>
              {DOC_STATUS_AR[document.status] ?? document.status}
            </Text>
          </View>
          {document.status === "REJECTED" && document.note ? (
            <Text style={{ color: "#b91c1c", fontSize: 11, marginTop: 4, textAlign: "right" }}>سبب الرفض: {document.note}</Text>
          ) : null}
          {document.status !== "APPROVED" ? (
            <View style={{ marginTop: 6, gap: 6 }}>
              <TextInput
                value={drafts[document.field] ?? ""}
                onChangeText={(text) => setDrafts({ ...drafts, [document.field]: text })}
                placeholder="الرقم أو التفاصيل"
                style={input}
              />
              <Pressable onPress={() => submit(document.field)} style={[button, { height: 36 }]}>
                <Text style={buttonText}>إرسال للمراجعة</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Row({ label, value, bold, green }: { label: string; value: string; bold?: boolean; green?: boolean }) {
  return (
    <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", paddingVertical: 4 }}>
      <Text style={{ color: green ? "#15803d" : "#334155", fontWeight: bold ? "900" : "500" }}>{label}</Text>
      <Text style={{ color: green ? "#15803d" : "#0f172a", fontWeight: bold ? "900" : "600" }}>{value}</Text>
    </View>
  );
}

const card = {
  backgroundColor: "#fff",
  borderRadius: 16,
  padding: 12,
  gap: 2,
} as const;
const label = { fontSize: 11, fontWeight: "700", color: "#475569", textAlign: "right" } as const;
const muted = { color: "#64748b", fontSize: 12 } as const;
const input = {
  backgroundColor: "#f1f5f9",
  borderRadius: 12,
  paddingHorizontal: 12,
  paddingVertical: 10,
  fontSize: 14,
  textAlign: "right",
} as const;
const button = {
  backgroundColor: "#ea580c",
  borderRadius: 12,
  height: 44,
  alignItems: "center",
  justifyContent: "center",
} as const;
const buttonText = { color: "#fff", fontWeight: "800", fontSize: 13 } as const;
