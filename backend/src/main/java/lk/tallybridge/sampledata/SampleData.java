package lk.tallybridge.sampledata;

import java.time.LocalDate;
import java.util.List;

import lk.tallybridge.money.Money;

/** One month of made-up records from the shop, the providers and the bank, plus the list of hidden faults. */
public record SampleData(List<Order> orders, List<ReportLine> reportLines, List<BankLine> bankLines,
		List<Fault> answerKey) {

	/** A sale in the shop's own records, and the provider the customer paid with. */
	public record Order(String orderRef, LocalDate date, Provider provider, Money amount) {
	}

	public enum TransactionType {
		PAYMENT, REFUND
	}

	/** One row of a payment provider's report. Refunds have a negative gross amount and no fee. */
	public record ReportLine(Provider provider, String transactionId, TransactionType type, String orderRef,
			LocalDate date, Money gross, Money fee, String payoutRef) {

		public Money net() {
			return gross.minus(fee);
		}

	}

	/** One credit on the bank statement. */
	public record BankLine(String bankRef, LocalDate date, String description, Money amount) {
	}

	/**
	 * One hidden mistake.
	 *
	 * @param reference the order, transaction, payout or bank reference to look at
	 * @param amount    the money affected
	 */
	public record Fault(FaultType type, String reference, Money amount) {
	}

}
