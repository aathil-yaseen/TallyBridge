package lk.tallybridge.sampledata;

import java.time.YearMonth;

/**
 * What to generate. The same spec always gives exactly the same data.
 *
 * @param month          the month the orders belong to
 * @param ordersPerDay   number of orders on each day, shared between the providers
 * @param faultsPerType  how many of each {@link FaultType} to hide
 * @param seed           start value for the random numbers
 */
public record SampleDataSpec(YearMonth month, int ordersPerDay, int faultsPerType, long seed) {

	/** Missing, duplicate, wrong amount and fee faults each need their own order. */
	private static final int ORDER_FAULT_TYPES = 4;
	/** Late and missing bank credits each need their own day. */
	private static final int PAYOUT_FAULT_TYPES = 2;

	public SampleDataSpec {
		if (ordersPerDay < Provider.values().length || faultsPerType < 0) {
			throw new IllegalArgumentException(
					"Each provider needs at least one order a day, and faultsPerType cannot be negative");
		}
		// At most half of the orders and days may be faulty, so that normal data remains.
		if (faultsPerType * ORDER_FAULT_TYPES * 2 > ordersPerDay * month.lengthOfMonth()
				|| faultsPerType * PAYOUT_FAULT_TYPES * 2 > month.lengthOfMonth()) {
			throw new IllegalArgumentException("Too many faults for this number of orders and days");
		}
	}

}
