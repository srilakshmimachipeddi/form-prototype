
// Reduce a phone number to digits so the same number always matches,
// however it was typed. Indian numbers are stored as their 10 digits:
// "+91 98765 43210", "0091 9876543210" and "09876543210" all become
// "9876543210". Other numbers keep all their digits.
const normalizePhone = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");

  if (digits.length === 14 && digits.startsWith("0091")) return digits.slice(4);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);

  return digits;
};

module.exports = normalizePhone;
