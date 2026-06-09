//
// Permissions required for orderCreateManualPayment mutation:
// - App must have 'write_orders' access scope
// - User must have 'mark_orders_as_paid' permission
// - The API client must be installed on a Shopify Plus store to use the amount field
//
// On non-Plus stores, you cannot use this mutation to record manual payments with an amount.
//
import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useState, useEffect } from "preact/hooks";

export default async () => {
  render(<PaymentAction />, document.body);
};

const CURRENCY_SYMBOLS = {
  USD: "$", CAD: "$", AUD: "$", NZD: "$", SGD: "$", HKD: "$",
  EUR: "€", GBP: "£", JPY: "¥", CNY: "¥",
  INR: "₹", KRW: "₩", CHF: "Fr", MXN: "$", BRL: "R$",
};

function getCurrencySymbol(code) {
  return CURRENCY_SYMBOLS[code] || code;
}

function PaymentAction() {
  const { data, query, close } = shopify;

  const tomorrow = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().split("T")[0];
  })();

  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [orderTotal, setOrderTotal] = useState(null);
  const [paymentType, setPaymentType] = useState("check");
  const [checkNumber, setCheckNumber] = useState("");
  const [checkDate, setCheckDate] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [mutationError, setMutationError] = useState("");

  useEffect(() => {
    const orderId = data.selected?.[0]?.id;
    if (!orderId) return;

    query(
      `query GetOrderTotal($id: ID!) {
        order(id: $id) {
          totalPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
        }
      }`,
      { variables: { id: orderId } }
    ).then(({ data: result }) => {
      const money = result?.order?.totalPriceSet?.shopMoney;
      if (money) {
        setCurrency(money.currencyCode);
        setOrderTotal(parseFloat(money.amount));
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

    const orderId = data.selected?.[0]?.id;

    try {
      // Query existing accumulated metafields
      const { data: existingData } = await query(
        `query GetExistingPaymentMeta($id: ID!) {
          order(id: $id) {
            checkPaymentAmount: metafield(namespace: "custom", key: "check_payment_amount") { value }
            checkPaymentDetails: metafield(namespace: "custom", key: "check_payment_details") { value }
          }
        }`,
        { variables: { id: orderId } }
      );

      const existingAmount = existingData?.order?.checkPaymentAmount?.value;
      const existingDetails = existingData?.order?.checkPaymentDetails?.value;

      // Validation: amount should not exceed remaining balance
      if (orderTotal !== null && (parseFloat(amount) > (orderTotal - (parseFloat(existingAmount) || 0)))) {
        setErrors({ amount: `Amount exceeds remaining balance (${getCurrencySymbol(currency)}${(orderTotal - (parseFloat(existingAmount) || 0)).toFixed(2)})` });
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

      // Attempt orderCreateManualPayment first — only write metafields if it succeeds
      let manualPaymentErrorMsg = "";
      try {
        const manualPaymentMutation = `mutation orderCreateManualPayment($id: ID!, $amount: MoneyInput, $processedAt: DateTime) {\n  orderCreateManualPayment(id: $id, amount: $amount, processedAt: $processedAt) {\n    order { id }\n    userErrors { field message }\n  }\n}`;
        const manualPaymentVariables = {
          id: orderId,
          amount: {
            amount: parseFloat(amount).toFixed(2),
            currencyCode: currency,
          },
          processedAt: new Date(checkDate).toISOString(),
        };
        const { data: manualResult, errors: manualErrors } = await query(manualPaymentMutation, { variables: manualPaymentVariables });
        if (manualErrors && manualErrors.length > 0) {
          manualPaymentErrorMsg = manualErrors[0].message;
        } else {
          const manualUserErrors = manualResult?.orderCreateManualPayment?.userErrors;
          if (manualUserErrors && manualUserErrors.length > 0) {
            manualPaymentErrorMsg = manualUserErrors.map(e => e.message).join(", ");
          }
        }
      } catch (err) {
        manualPaymentErrorMsg = err?.message || String(err);
      }

      if (manualPaymentErrorMsg) {
        setMutationError("Failed to record manual payment. Error: " + manualPaymentErrorMsg);
        return;
      }

      // Manual payment succeeded — now persist the metafields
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
                ownerId: orderId,
                namespace: "custom",
                key: "check_payment_amount",
                value: String(newAmount),
                type: "single_line_text_field",
              },
              {
                ownerId: orderId,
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
      setMutationError(err?.message || "Failed to save metafields. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <s-admin-action heading="Record Check Payment">
      <s-stack direction="block" gap="base">

        <s-grid gridTemplateColumns="1fr 1fr" gap="base">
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

          <s-select
            label="Payment Type"
          >

            <s-option value="check">Check</s-option>

          </s-select>
        </s-grid>

        <s-text-field
          label="Check Number"
          value={checkNumber}
          onInput={(e) => { setCheckNumber(e.target.value); setErrors((prev) => ({ ...prev, checkNumber: undefined })); }}
          placeholder="e.g. 1042"
          error={errors.checkNumber}
        />

        <s-box inlineSize="100%">
          <s-date-field
            label="Receipt Date"
            value={checkDate}
            disallow={`${tomorrow}--`}
            onChange={(e) => { setCheckDate(e.target.value); setErrors((prev) => ({ ...prev, checkDate: undefined })); }}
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
