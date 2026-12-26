package lk.tallybridge.ingestion;

/**
 * What a payment company agreed to.
 *
 * @param agreedFeeBasisPoints its fee (3% = 300)
 * @param payoutDays           days between a sale and the money reaching the bank
 */
public record ProviderContract(String name, int agreedFeeBasisPoints, int payoutDays) {
}
