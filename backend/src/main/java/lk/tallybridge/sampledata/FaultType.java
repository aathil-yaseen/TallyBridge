package lk.tallybridge.sampledata;

/** The mistakes we hide in the sample files on purpose. */
public enum FaultType {

	/** The customer paid, but the provider report has no row for the order. */
	MISSING_IN_REPORT,
	/** The provider report has the same transaction twice. */
	DUPLICATE_IN_REPORT,
	/** The provider reports less than the order amount. */
	WRONG_AMOUNT,
	/** The provider charged more than the agreed fee. */
	FEE_DIFFERENCE,
	/** The money reached the bank later than agreed. */
	LATE_PAYOUT,
	/** The provider says it paid, but the bank has no credit. */
	MISSING_BANK_CREDIT,
	/** The bank has a credit that belongs to no payout. */
	UNKNOWN_BANK_CREDIT

}
