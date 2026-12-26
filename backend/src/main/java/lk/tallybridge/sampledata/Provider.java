package lk.tallybridge.sampledata;

/** The made-up payment companies. Each one sends its report in its own format. */
public enum Provider {

	DEMOPAY("DEMOPAY", "DP"),
	QUICKPAY("QUICKPAY", "QP");

	private final String bankName;
	private final String payoutPrefix;

	Provider(String bankName, String payoutPrefix) {
		this.bankName = bankName;
		this.payoutPrefix = payoutPrefix;
	}

	/** The name shown on the bank statement. */
	public String bankName() {
		return bankName;
	}

	/** The start of every payout reference, such as DP-2026-11-01. */
	public String payoutPrefix() {
		return payoutPrefix;
	}

}
