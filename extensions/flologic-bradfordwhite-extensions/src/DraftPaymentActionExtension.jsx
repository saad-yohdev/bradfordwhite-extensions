import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

export default async () => {
  render(<DraftPaymentAction />, document.body);
};

const CURRENCY_SYMBOLS = {
  USD: "$", CAD: "$", AUD: "$", NZD: "$", SGD: "$", HKD: "$",
  EUR: "€", GBP: "£", JPY: "¥", CNY: "¥",
  INR: "₹", KRW: "₩", CHF: "Fr", MXN: "$", BRL: "R$",
};

function getCurrencySymbol(code) {
  return CURRENCY_SYMBOLS[code] || code;
}

function DraftPaymentAction() {
  const { data, query, close } = shopify;

  const tomorrow = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split("T")[0];
  })();

  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [draftTotal, setDraftTotal] = useState(null);
  const [checkNumber, setCheckNumber] = useState("");
  const [checkDate, setCheckDate] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [mutationError, setMutationError] = useState("");

  useEffect(() => {
    const draftOrderId = data.selected?.[0]?.id;
    if (!draftOrderId) return;

    query(
      `query GetDraftOrderTotal($id: ID!) {
        draftOrder(id: $id) {
          totalPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
        }
      }`,
      { variables: { id: draftOrderId } }
    ).then(({ data: result }) => {
      const money = result?.draftOrder?.totalPriceSet?.shopMoney;
      if (money) {
        setCurrency(money.currencyCode);
        setDraftTotal(parseFloat(money.amount));
      }
    });
  }, []);

  const handleRecordPayment = async () => {
    const newErrors = {};
    if (!amount || isNaN(parseFloat(amount))) newErrors.amount = "Amount is required";
    if (!checkNumber.trim()) newErrors.checkNumber = "Check number is required";
    if (!checkDate) newErrors.checkDate = "Receipt date is required";

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setErrors({});
    setMutationError("");
    setSubmitting(true);

    const draftOrderId = data.selected?.[0]?.id;

    try {
      const { data: existingData } = await query(
        `query GetExistingDraftPaymentMeta($id: ID!) {
          draftOrder(id: $id) {
            checkPaymentAmount: metafield(namespace: "custom", key: "check_payment_amount") { value }
            checkPaymentDetails: metafield(namespace: "custom", key: "check_payment_details") { value }
          }
        }`,
        { variables: { id: draftOrderId } }
      );

      const existingAmount = existingData?.draftOrder?.checkPaymentAmount?.value;
      const existingDetails = existingData?.draftOrder?.checkPaymentDetails?.value;

      if (draftTotal !== null && (parseFloat(amount) > (draftTotal - (parseFloat(existingAmount) || 0)))) {
        setErrors({ amount: `Amount exceeds remaining balance (${getCurrencySymbol(currency)}${(draftTotal - (parseFloat(existingAmount) || 0)).toFixed(2)})` });
        setSubmitting(false);
        return;
      }

      const newAmount = existingAmount
        ? (parseFloat(existingAmount) + parseFloat(amount)).toFixed(2)
        : parseFloat(amount).toFixed(2);

      const paymentEntry = `Payment: (Amount:${parseFloat(amount).toFixed(2)};Check no:${checkNumber.trim()};Date:${checkDate})`;
      const newDetails = existingDetails
        ? `${existingDetails}, ${paymentEntry}`
        : paymentEntry;

      const result = await query(
        `mutation MetafieldsSet($metafields: [MetafieldsSetInput!]!) {
          metafieldsSet(metafields: $metafields) {
            metafields { id key }
            userErrors { field message }
          }
        }`,
        {
          variables: {
            metafields: [
              {
                ownerId: draftOrderId,
                namespace: "custom",
                key: "check_payment_amount",
                value: String(newAmount),
                type: "single_line_text_field",
              },
              {
                ownerId: draftOrderId,
                namespace: "custom",
                key: "check_payment_details",
                value: newDetails,
                type: "single_line_text_field",
              },
            ],
          },
        }
      );

      const userErrors = result?.data?.metafieldsSet?.userErrors;
      if (userErrors && userErrors.length > 0) {
        setMutationError(userErrors.map((e) => e.message).join("; "));
        return;
      }

      close();
    } catch (err) {
      setMutationError(err?.message || "Failed to save payment. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <s-admin-action heading="Record Check Payment">
      <s-stack direction="block" gap="base">

        <s-text-field
          label="Amount"
          type="number"
          value={amount}
          prefix={getCurrencySymbol(currency)}
          onInput={(e) => {
            const val = e.target.value.replace(/[^0-9.]/g, "").replace(/^(\d*\.?\d{0,2}).*$/, "$1");
            setAmount(val);
            setErrors((prev) => ({ ...prev, amount: undefined }));
          }}
          error={errors.amount}
        />

        <s-text-field
          label="Check Number"
          value={checkNumber}
          onInput={(e) => {
            setCheckNumber(e.target.value);
            setErrors((prev) => ({ ...prev, checkNumber: undefined }));
          }}
          placeholder="e.g. 1042"
          error={errors.checkNumber}
        />

        <s-box inlineSize="100%">
          <s-date-field
            label="Receipt Date"
            value={checkDate}
            disallow={`${tomorrow}--`}
            onChange={(e) => {
              setCheckDate(e.target.value);
              setErrors((prev) => ({ ...prev, checkDate: undefined }));
            }}
            error={errors.checkDate}
          />
        </s-box>

        {mutationError ? (
          <s-banner tone="critical">{mutationError}</s-banner>
        ) : null}

      </s-stack>

      <s-button slot="primary-action" onClick={handleRecordPayment} disabled={submitting}>
        {submitting ? "Saving..." : "Record Check Payment"}
      </s-button>
    </s-admin-action>
  );
}
