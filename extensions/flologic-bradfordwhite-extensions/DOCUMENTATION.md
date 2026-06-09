# Shopify Admin Check Payment Extension Documentation

## Overview

This extension provides two main components for Shopify Admin:
- **BlockExtension**: Displays payment status, order total, paid amount, balance, and payment history for check payments on an order.
- **PaymentActionExtension**: Allows merchants to record a check payment against an order, storing the amount, check number, and receipt date in metafields.

---


## BlockExtension.jsx

### Purpose
Shows a summary of the order's payment status, including total, paid, and balance. Displays a history of check payments recorded for the order. Provides a button to launch the payment action extension for recording a new check payment.



### Get Order & Metafields
The extension fetches the order total and payment metafields using a single GraphQL query named `GetOrderData`:

```js
query(
  `query GetOrderData($id: ID!) {
    order(id: $id) {
      totalPriceSet {
        shopMoney {
          amount
          currencyCode
        }
      }
      checkPaymentAmount: metafield(namespace: "custom", key: "check_payment_amount") { value }
      checkPaymentDetails: metafield(namespace: "custom", key: "check_payment_details") { value }
    }
  }`,
  { variables: { id: orderId } }
)
```

**Sample Response (one check):**
```json
{
  "order": {
    "totalPriceSet": { "shopMoney": { "amount": "100.00", "currencyCode": "USD" } },
    "checkPaymentAmount": { "value": "60.00" },
    "checkPaymentDetails": { "value": "Payment: (Amount:50.00;Check no:123;Date:2024-01-01)" }
  }
}
```
**Sample Response (multiple checks):**
```json
{
  "order": {
    "totalPriceSet": { "shopMoney": { "amount": "100.00", "currencyCode": "USD" } },
    "checkPaymentAmount": { "value": "60.00" },
    "checkPaymentDetails": { "value": "Payment: (Amount:50.00;Check no:123;Date:2024-01-01), Payment: (Amount:10.00;Check no:124;Date:2024-01-02)" }
  }
}
```


### Parse Metafields Logic
The payment history is stored as a comma-separated string. To parse it:

```js
const entries = paymentMeta.details.split(/, ?(?=Payment:)/);
entries.map(entry => {
  const inner = entry.replace(/^Payment:\s*\(|\)$/g, "");
  const parts = {};
  inner.split(";").forEach(p => {
    const idx = p.indexOf(":");
    if (idx !== -1) parts[p.slice(0, idx).trim()] = p.slice(idx + 1).trim();
  });
  // parts["Amount"], parts["Check no"], parts["Date"]
});
```
This logic extracts each payment's amount, check number, and date for display.

### Balance Amount Management
The balance is calculated as order amount - paid amount:

```js
const balance = orderTotal !== null && paymentMeta?.amount
  ? (parseFloat(orderTotal) - parseFloat(paymentMeta.amount)).toFixed(2)
  : null;
```
If the balance is zero or less, the order is considered "Paid in Full".



## PaymentActionExtension.jsx

### Purpose
Allows the merchant to record a new check payment for an order. Updates metafields to accumulate payment amount and append payment details.


### Get Order & Metafields
This function fetches the order amount and curreny code. 

```js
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
)
```
**Sample Response:**
```json
{
  "order": {
    "totalPriceSet": {
      "shopMoney": {
        "amount": "100.00",
        "currencyCode": "USD"
      }
    }
  }
}
```

When saving, fetches existing payment metafields:

```js
query(
  `query GetExistingPaymentMeta($id: ID!) {
    order(id: $id) {
      checkPaymentAmount: metafield(namespace: "custom", key: "check_payment_amount") { value }
      checkPaymentDetails: metafield(namespace: "custom", key: "check_payment_details") { value }
    }
  }`,
  { variables: { id: orderId } }
)
```

**Sample Response (one check):**
```json
{
  "order": {   
    "checkPaymentAmount": { "value": "60.00" },
    "checkPaymentDetails": { "value": "Payment: (Amount:50.00;Check no:123;Date:2024-01-01)" }
  }
}
```
**Sample Response (multiple checks):**
```json
{
  "order": {    
    "checkPaymentAmount": { "value": "60.00" },
    "checkPaymentDetails": { "value": "Payment: (Amount:50.00;Check no:123;Date:2024-01-01), Payment: (Amount:10.00;Check no:124;Date:2024-01-02)" }
  }
}
```

### Parse Metafields Logic
This code updates an order’s check payment metafields by adding the new payment amount to any existing total and appending a formatted payment entry to the payment details log, ensuring previous payments are preserved.

```js
const existingAmount = existingData?.order?.checkPaymentAmount?.value;
const existingDetails = existingData?.order?.checkPaymentDetails?.value;

const newAmount = existingAmount
  ? (parseFloat(existingAmount) + parseFloat(amount)).toFixed(2)
  : parseFloat(amount).toFixed(2);

const paymentEntry = `Payment: (Amount:${parseFloat(amount).toFixed(2)};Check no:${checkNumber.trim()};Date:${checkDate})`;
const newDetails = existingDetails
  ? `${existingDetails}, ${paymentEntry}`
  : paymentEntry;
```

### Save Metafields
Saves the new values using a mutation:

```js
mutation MetafieldsSet($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) {
    metafields { id key }
    userErrors { field message }
  }
}
```
Variables:
```js
{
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
  ]
}
```



## Data Model

- **Metafields Used:**
  - `custom.check_payment_amount`: Stores the total amount paid by check.
  - `custom.check_payment_details`: Stores a comma-separated history of check payments (amount, check number, date).

---


## Usage

1. **BlockExtension** is shown in the order admin, summarizing payment status and history.
2. Merchant clicks "Record Check Payment" to open **PaymentActionExtension**.
3. Merchant enters payment details and saves. The extension updates the metafields and refreshes the summary.



## References
- [Shopify Admin UI Extensions Documentation](https://shopify.dev/docs/apps/admin/admin-actions-and-blocks)
- [Shopify Metafields](https://shopify.dev/docs/api/admin-graphql/2023-10/objects/Metafield)


