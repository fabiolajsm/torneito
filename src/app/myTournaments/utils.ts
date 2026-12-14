import { PersonDraft } from "./types";

export function normalizePersonName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");
}

export function formatPersonMeta(
  age: string,
  contact: string,
  yearsLabel: string,
): string {
  return [age ? `${age} ${yearsLabel}` : "", contact]
    .filter(Boolean)
    .join(" · ");
}

export type PersonFieldValidationMessages = {
  invalidName: string;
  invalidAge: string;
  contactTooLong: string;
};

function isValidAge(rawAge: string): boolean {
  const trimmed = rawAge.trim();
  if (!trimmed) return true;
  if (!/^\d+$/.test(trimmed)) return false;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 150;
}

export function validatePersonFields(
  draft: Pick<PersonDraft, "full_name" | "age" | "contact">,
  messages: PersonFieldValidationMessages,
): string | null {
  const fullName = draft.full_name.trim();
  const contact = draft.contact.trim();

  if (!fullName || fullName.length > 120) {
    return messages.invalidName;
  }
  if (!isValidAge(draft.age)) {
    return messages.invalidAge;
  }
  if (contact.length > 500) {
    return messages.contactTooLong;
  }

  return null;
}

export function hasDuplicatePersonName(
  fullName: string,
  existingNames: Iterable<string>,
): boolean {
  const target = normalizePersonName(fullName);
  for (const name of existingNames) {
    if (normalizePersonName(name) === target) return true;
  }
  return false;
}
