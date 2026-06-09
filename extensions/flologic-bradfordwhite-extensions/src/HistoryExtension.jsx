import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState, useEffect } from "preact/hooks";

export default async () => {
    render(<HistoryAction />, document.body);
};

const CURRENCY_SYMBOLS = {
    USD: "$", CAD: "$", AUD: "$", NZD: "$", SGD: "$", HKD: "$",
    EUR: "€", GBP: "£", JPY: "¥", CNY: "¥",
    INR: "₹", KRW: "₩", CHF: "Fr", MXN: "$", BRL: "R$",
};

function getCurrencySymbol(code) {
    return CURRENCY_SYMBOLS[code] || code;
}

function HistoryAction() {
    const { data, query, close } = shopify;

    const [currency, setCurrency] = useState("USD");
    const [details, setDetails] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const orderId = data.selected?.[0]?.id;
        if (!orderId) {
            setError("No order ID found.");
            setLoading(false);
            return;
        }

        query(
            `query GetPaymentHistory($id: ID!) {
        order(id: $id) {
          totalPriceSet {
            shopMoney { currencyCode }
          }
          checkPaymentDetails: metafield(namespace: "custom", key: "check_payment_details") { value }
        }
      }`,
            { variables: { id: orderId } }
        ).then(({ data: result, errors }) => {
            if (errors && errors.length > 0) {
                setError(errors[0].message);
                return;
            }
            const order = result?.order;
            if (!order) {
                setError("Order not found.");
                return;
            }
            setCurrency(order.totalPriceSet?.shopMoney?.currencyCode || "USD");
            const raw = order.checkPaymentDetails?.value || "";
            if (raw) {
                setDetails(raw.split(", ").map((entry, i) => {
                    const amountMatch = entry.match(/Amount:([\d.]+)/);
                    const checkMatch = entry.match(/Check no:([^;)]+)/);
                    const dateMatch = entry.match(/Date:([^)]+)/);
                    return {
                        index: i + 1,
                        amount: amountMatch ? amountMatch[1] : null,
                        checkNo: checkMatch ? checkMatch[1].trim() : null,
                        date: dateMatch ? dateMatch[1].trim() : null,
                    };
                }));
            }
        }).catch(() => setError("Failed to load payment history."))
            .finally(() => setLoading(false));
    }, []);

    return (
        <s-admin-action heading="Payment History" secondary-action-label="Close">
            <s-stack direction="block" gap="base">

                {loading && <s-text>Loading...</s-text>}

                {!loading && error && (
                    <s-banner tone="critical">{error}</s-banner>
                )}

                {!loading && !error && details.length === 0 && (
                    <s-text tone="subdued">No payment history found.</s-text>
                )}

                {!loading && !error && details.length > 0 && (
                    <s-stack direction="block" gap="tight">
                        <s-grid gridTemplateColumns="auto 1fr 1fr 1fr" gap="base">
                            <s-text tone="subdued">#</s-text>
                            <s-text tone="subdued">Check No.</s-text>
                            <s-text tone="subdued">Amount</s-text>
                            <s-text tone="subdued">Date</s-text>
                        </s-grid>
                        <s-divider />
                        {details.map((row) => (
                            <s-grid key={row.index} gridTemplateColumns="auto 1fr 1fr 1fr" gap="base">
                                <s-text tone="subdued">{row.index})</s-text>
                                <s-text>{row.checkNo || "—"}</s-text>
                                <s-text type="strong">{row.amount ? `${getCurrencySymbol(currency)}${row.amount}` : "—"}</s-text>
                                <s-text>{row.date || "—"}</s-text>
                            </s-grid>
                        ))}
                    </s-stack>
                )}

            </s-stack>


        </s-admin-action>
    );
}

