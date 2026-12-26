package lk.tallybridge.ingestion;

import java.time.LocalDate;
import java.util.List;

import lk.tallybridge.money.Money;

/** One uploaded file with only good rows, turned into records the rest of the application can use. */
public record ImportedFile(long importId, String sourceName, List<Entry> entries) {

	/** One row. Every kind of file has its own type, but all have a reference and a date. */
	public sealed interface Entry {

		String reference();

		LocalDate date();

	}

	/** A sale in the shop's records, with the name of the provider the customer paid with. */
	public record ShopOrder(String reference, LocalDate date, String provider, Money amount) implements Entry {
	}

	/** A payment or refund in a provider's report. Every provider's format ends up in this same shape. */
	public record ProviderTransaction(String reference, LocalDate date, String provider, boolean refund,
			String orderRef, Money gross, Money fee, String payoutRef) implements Entry {
	}

	/** Money on the bank statement. */
	public record BankCredit(String reference, LocalDate date, String description, Money amount) implements Entry {
	}

}
