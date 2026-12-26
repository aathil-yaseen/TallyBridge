package lk.tallybridge.sampledata;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Currency;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import lk.tallybridge.money.Money;
import lk.tallybridge.sampledata.SampleData.BankLine;
import lk.tallybridge.sampledata.SampleData.Fault;
import lk.tallybridge.sampledata.SampleData.Order;
import lk.tallybridge.sampledata.SampleData.ReportLine;
import lk.tallybridge.sampledata.SampleData.TransactionType;

/**
 * Makes one month of shop, provider and bank records, and hides known faults in them.
 *
 * <p>Each provider sends one payout for each day's orders, which reaches the bank the next day.
 */
public class SampleDataGenerator {

	public static final int AGREED_FEE_BASIS_POINTS = 300;
	public static final int NORMAL_BANK_DELAY_DAYS = 1;

	private static final int WRONG_FEE_BASIS_POINTS = 350;
	private static final int LATE_BANK_DELAY_DAYS = 6;
	private static final int DAYS_BETWEEN_REFUNDS = 5;

	/** What one provider owes for one day. */
	private record Payout(Provider provider, LocalDate day) {

		String ref() {
			return provider.payoutPrefix() + "-" + day;
		}

	}

	private static final Currency LKR = Currency.getInstance("LKR");

	private final SampleDataSpec spec;
	private final Random random;

	private final List<Order> orders = new ArrayList<>();
	private final List<ReportLine> reportLines = new ArrayList<>();
	private final List<BankLine> bankLines = new ArrayList<>();
	private final List<Fault> answerKey = new ArrayList<>();
	private int nextTransaction = 1;
	private int nextBankLine = 1;

	private SampleDataGenerator(SampleDataSpec spec) {
		this.spec = spec;
		this.random = new Random(spec.seed());
	}

	public static SampleData generate(SampleDataSpec spec) {
		return new SampleDataGenerator(spec).generate();
	}

	private SampleData generate() {
		createOrders();
		Map<Order, FaultType> orderFaults = chooseFaults(orders,
				List.of(FaultType.MISSING_IN_REPORT, FaultType.DUPLICATE_IN_REPORT, FaultType.WRONG_AMOUNT,
						FaultType.FEE_DIFFERENCE));
		List<LocalDate> days = spec.month().atDay(1).datesUntil(spec.month().plusMonths(1).atDay(1)).toList();
		List<Payout> payouts = days.stream()
				.flatMap(day -> Arrays.stream(Provider.values()).map(provider -> new Payout(provider, day)))
				.toList();
		Map<Payout, FaultType> payoutFaults = chooseFaults(payouts,
				List.of(FaultType.LATE_PAYOUT, FaultType.MISSING_BANK_CREDIT));

		for (Payout payout : payouts) {
			Money amount = reportPayout(payout, orderFaults);
			payToBank(payout, amount, payoutFaults.get(payout));
		}
		addUnknownBankCredits(days);
		bankLines.sort((a, b) -> a.date().compareTo(b.date()));

		return new SampleData(List.copyOf(orders), List.copyOf(reportLines), List.copyOf(bankLines),
				List.copyOf(answerKey));
	}

	private void createOrders() {
		Provider[] providers = Provider.values();
		int number = 1;
		for (int day = 1; day <= spec.month().lengthOfMonth(); day++) {
			for (int i = 0; i < spec.ordersPerDay(); i++) {
				orders.add(new Order("ORD-%06d".formatted(number++), spec.month().atDay(day),
						providers[i % providers.length], randomAmount(1_000, 50_000)));
			}
		}
	}

	/** Picks different random items for each fault type, so one item never has two faults. */
	private <T> Map<T, FaultType> chooseFaults(List<T> items, List<FaultType> types) {
		List<T> shuffled = new ArrayList<>(items);
		Collections.shuffle(shuffled, random);
		Map<T, FaultType> chosen = new HashMap<>();
		int next = 0;
		for (FaultType type : types) {
			for (int i = 0; i < spec.faultsPerType(); i++) {
				chosen.put(shuffled.get(next++), type);
			}
		}
		return chosen;
	}

	/** Writes the provider's rows for one payout and returns the money it owes. */
	private Money reportPayout(Payout payout, Map<Order, FaultType> orderFaults) {
		Money owed = new Money(0, LKR);
		for (Order order : ordersIn(payout)) {
			FaultType fault = orderFaults.get(order);
			if (fault == FaultType.MISSING_IN_REPORT) {
				addFault(fault, order.orderRef(), order.amount());
				continue;
			}
			ReportLine line = paymentFor(order, payout, fault);
			reportLines.add(line);
			owed = owed.plus(line.net());
			if (fault == FaultType.DUPLICATE_IN_REPORT) {
				// The row is repeated in the report, but the provider pays for it only once.
				reportLines.add(line);
				addFault(fault, line.transactionId(), line.gross());
			}
		}
		if (payout.day().getDayOfMonth() % DAYS_BETWEEN_REFUNDS == 0) {
			owed = refundOneOrderFromTheDayBefore(payout, owed, orderFaults);
		}
		return owed;
	}

	private ReportLine paymentFor(Order order, Payout payout, FaultType fault) {
		Money gross = order.amount();
		if (fault == FaultType.WRONG_AMOUNT) {
			Money shortBy = randomAmount(100, 500);
			gross = gross.minus(shortBy);
			addFault(fault, order.orderRef(), shortBy);
		}
		Money fee = gross.feeAt(AGREED_FEE_BASIS_POINTS);
		if (fault == FaultType.FEE_DIFFERENCE) {
			Money wrongFee = gross.feeAt(WRONG_FEE_BASIS_POINTS);
			addFault(fault, order.orderRef(), wrongFee.minus(fee));
			fee = wrongFee;
		}
		return new ReportLine(order.provider(), nextTransactionId(), TransactionType.PAYMENT, order.orderRef(),
				order.date(), gross, fee, payout.ref());
	}

	/** Refunds are normal business, not faults. A refund is skipped if the payout could not cover it. */
	private Money refundOneOrderFromTheDayBefore(Payout payout, Money owed, Map<Order, FaultType> orderFaults) {
		for (Order order : ordersIn(new Payout(payout.provider(), payout.day().minusDays(1)))) {
			Money left = owed.minus(order.amount());
			if (!orderFaults.containsKey(order) && !left.isNegative()) {
				Money zero = new Money(0, LKR);
				reportLines.add(new ReportLine(order.provider(), nextTransactionId(), TransactionType.REFUND,
						order.orderRef(), payout.day(), zero.minus(order.amount()), zero, payout.ref()));
				return left;
			}
		}
		return owed;
	}

	private void payToBank(Payout payout, Money amount, FaultType fault) {
		if (amount.isZero()) {
			return;
		}
		if (fault == FaultType.MISSING_BANK_CREDIT) {
			addFault(fault, payout.ref(), amount);
			return;
		}
		int delay = NORMAL_BANK_DELAY_DAYS;
		if (fault == FaultType.LATE_PAYOUT) {
			delay = LATE_BANK_DELAY_DAYS;
			addFault(fault, payout.ref(), amount);
		}
		addBankLine(payout.day().plusDays(delay), payout.provider().bankName() + " " + payout.ref(), amount);
	}

	private void addUnknownBankCredits(List<LocalDate> days) {
		for (int i = 0; i < spec.faultsPerType(); i++) {
			Money amount = randomAmount(1_000, 50_000);
			String bankRef = addBankLine(days.get(random.nextInt(days.size())), "CASH DEPOSIT", amount);
			addFault(FaultType.UNKNOWN_BANK_CREDIT, bankRef, amount);
		}
	}

	private String addBankLine(LocalDate date, String description, Money amount) {
		String bankRef = "BNK-%06d".formatted(nextBankLine++);
		bankLines.add(new BankLine(bankRef, date, description, amount));
		return bankRef;
	}

	private void addFault(FaultType type, String reference, Money amount) {
		answerKey.add(new Fault(type, reference, amount));
	}

	private List<Order> ordersIn(Payout payout) {
		int first = (payout.day().getDayOfMonth() - 1) * spec.ordersPerDay();
		return orders.subList(first, first + spec.ordersPerDay()).stream()
				.filter(order -> order.provider() == payout.provider())
				.toList();
	}

	private Money randomAmount(int minRupees, int maxRupees) {
		return new Money(random.nextLong(minRupees * 100L, maxRupees * 100L + 1), LKR);
	}

	private String nextTransactionId() {
		return "TXN-%06d".formatted(nextTransaction++);
	}

}
