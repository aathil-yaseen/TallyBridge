package lk.tallybridge.matching;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import lk.tallybridge.ingestion.ImportedFile;
import lk.tallybridge.ingestion.ImportedFile.BankCredit;
import lk.tallybridge.ingestion.ImportedFile.Entry;
import lk.tallybridge.ingestion.ImportedFile.ProviderTransaction;
import lk.tallybridge.ingestion.ImportedFile.ShopOrder;
import lk.tallybridge.ingestion.ProviderContract;
import lk.tallybridge.matching.MatchingReport.PaymentLine;
import lk.tallybridge.matching.MatchingReport.Problem;
import lk.tallybridge.matching.MatchingReport.Status;
import lk.tallybridge.matching.MatchingReport.Summary;
import lk.tallybridge.matching.MatchingReport.Waiting;
import lk.tallybridge.money.Money;

/**
 * Follows every payment through three records: shop order, provider report, bank statement.
 *
 * <p>An order is found in the report by its order reference. The report says which payout the payment is in,
 * and the payout is found on the bank statement by its payout reference. It uses no database.
 */
final class Matcher {

	/** Names are compared in capitals, because the shop writes DEMOPAY and we call it DemoPay. */
	private record Key(String provider, String reference) {

		Key {
			provider = provider.toUpperCase(Locale.ROOT);
		}

	}

	/** The days one file has records for. */
	private record Period(Class<? extends Entry> kind, String source, LocalDate from, LocalDate to) {
	}

	private record Check(Status status, String reason) {

		static final Check MATCHED = new Check(Status.MATCHED, null);

	}

	private final Map<String, ProviderContract> contracts = new LinkedHashMap<>();
	private final List<Period> periods = new ArrayList<>();
	private final Set<Problem> problems = new LinkedHashSet<>();
	private final List<Waiting> waiting = new ArrayList<>();
	private final Map<Key, List<ProviderTransaction>> paymentsByOrder = new HashMap<>();
	private final Map<Key, Check> payoutChecks = new HashMap<>();
	private final Set<BankCredit> usedCredits = new HashSet<>();

	private final List<ShopOrder> orders;
	private final List<ProviderTransaction> transactions;
	private final List<BankCredit> credits;

	private Matcher(List<ImportedFile> files, List<ProviderContract> contracts) {
		contracts.forEach(contract -> this.contracts.put(contract.name(), contract));
		files.forEach(file -> periods.add(periodOf(file)));
		this.orders = combine(files, ShopOrder.class);
		this.transactions = combine(files, ProviderTransaction.class);
		this.credits = combine(files, BankCredit.class);
	}

	/** @param files uploaded files, oldest first */
	static MatchingReport match(List<ImportedFile> files, List<ProviderContract> contracts) {
		return new Matcher(files, contracts).match();
	}

	private MatchingReport match() {
		checkPayouts();
		transactions.stream()
				.filter(transaction -> !transaction.refund())
				.forEach(payment -> paymentsByOrder
						.computeIfAbsent(new Key(payment.provider(), payment.orderRef()), key -> new ArrayList<>())
						.add(payment));

		List<PaymentLine> payments = new ArrayList<>();
		for (ShopOrder order : orders) {
			Check check = checkOrder(order);
			payments.add(new PaymentLine(order.reference(), order.date(), order.provider(), order.amount(),
					check.status(), check.reason()));
		}
		checkPaymentsWithoutAnOrder();
		checkUnusedCredits();

		Summary summary = new Summary(payments.size(), count(payments, Status.MATCHED),
				count(payments, Status.UNMATCHED), count(payments, Status.WAITING), problems.size());
		return new MatchingReport(summary, payments, List.copyOf(problems), waiting);
	}

	/**
	 * Puts the same kind of record from all files together, using each reference once.
	 * So it does no harm when two files both contain the same days.
	 */
	private <T extends Entry> List<T> combine(List<ImportedFile> files, Class<T> kind) {
		Map<Key, T> latest = new LinkedHashMap<>();
		for (ImportedFile file : files) {
			Set<String> seenInThisFile = new HashSet<>();
			for (Entry entry : file.entries()) {
				if (!kind.isInstance(entry)) {
					continue;
				}
				T record = kind.cast(entry);
				T earlier = latest.put(new Key(file.sourceName(), record.reference()), record);
				boolean repeated = !seenInThisFile.add(record.reference());
				if (earlier != null && !earlier.equals(record)) {
					addProblem(ProblemType.CONFLICTING_ROWS, file.sourceName(), record.reference(), amountOf(record),
							"Two rows have this reference but different details. The newest one is used");
				}
				else if (repeated) {
					addProblem(ProblemType.DUPLICATE_IN_REPORT, file.sourceName(), record.reference(), amountOf(record),
							"The same row is in the file more than once. It is counted once");
				}
			}
		}
		return List.copyOf(latest.values());
	}

	private void checkPayouts() {
		Map<Key, List<ProviderTransaction>> payouts = new LinkedHashMap<>();
		for (ProviderTransaction transaction : transactions) {
			payouts.computeIfAbsent(new Key(transaction.provider(), transaction.payoutRef()), key -> new ArrayList<>())
					.add(transaction);
		}
		payouts.forEach((key, contents) -> payoutChecks.put(key, checkPayout(contents)));
	}

	/** Adds up one payout and looks for that money in the bank. */
	private Check checkPayout(List<ProviderTransaction> contents) {
		String provider = contents.getFirst().provider();
		String payoutRef = contents.getFirst().payoutRef();
		Money owed = contents.stream()
				.map(transaction -> transaction.gross().minus(transaction.fee()))
				.reduce(Money::plus)
				.orElseThrow();
		LocalDate dueDate = contents.stream().map(Entry::date).max(LocalDate::compareTo).orElseThrow()
				.plusDays(contracts.get(provider).payoutDays());

		List<BankCredit> received = credits.stream()
				.filter(credit -> mentions(credit, provider) && mentions(credit, payoutRef))
				.toList();
		usedCredits.addAll(received);

		if (received.isEmpty()) {
			if (owed.isZero()) {
				return Check.MATCHED;
			}
			if (!hasFileFor(BankCredit.class, null, dueDate)) {
				return new Check(Status.WAITING, "No uploaded bank statement covers " + dueDate);
			}
			String reason = "Payout " + payoutRef + " (" + owed + ") was due on " + dueDate + " but is not in the bank";
			addProblem(ProblemType.MISSING_BANK_CREDIT, provider, payoutRef, owed, reason);
			return new Check(Status.UNMATCHED, reason);
		}

		Money arrived = received.stream().map(BankCredit::amount).reduce(Money::plus).orElseThrow();
		LocalDate arrivedOn = received.stream().map(Entry::date).max(LocalDate::compareTo).orElseThrow();
		if (arrivedOn.isAfter(dueDate)) {
			addProblem(ProblemType.LATE_PAYOUT, provider, payoutRef, arrived,
					"Due on " + dueDate + " but arrived on " + arrivedOn);
		}
		if (!arrived.equals(owed)) {
			String reason = "Payout " + payoutRef + " should be " + owed + " but the bank received " + arrived;
			addProblem(ProblemType.WRONG_BANK_AMOUNT, provider, payoutRef, owed.minus(arrived), reason);
			return new Check(Status.UNMATCHED, reason);
		}
		return Check.MATCHED;
	}

	private Check checkOrder(ShopOrder order) {
		List<ProviderTransaction> payments = paymentsByOrder.remove(new Key(order.provider(), order.reference()));
		if (payments == null) {
			if (!hasFileFor(ProviderTransaction.class, order.provider(), order.date())) {
				return new Check(Status.WAITING, "No uploaded " + nameOf(order.provider()) + " report covers " + order.date());
			}
			String reason = "The order is not in the " + nameOf(order.provider()) + " report";
			addProblem(ProblemType.MISSING_IN_REPORT, order.provider(), order.reference(), order.amount(), reason);
			return new Check(Status.UNMATCHED, reason);
		}

		Set<String> reasons = new LinkedHashSet<>();
		checkAmount(order, payments, reasons);
		payments.forEach(payment -> checkFee(payment, reasons));

		Set<String> waitingFor = new LinkedHashSet<>();
		for (ProviderTransaction payment : payments) {
			Check payout = payoutChecks.get(new Key(payment.provider(), payment.payoutRef()));
			if (payout.status() == Status.UNMATCHED) {
				reasons.add(payout.reason());
			}
			else if (payout.status() == Status.WAITING) {
				waitingFor.add(payout.reason());
			}
		}
		if (!reasons.isEmpty()) {
			return new Check(Status.UNMATCHED, String.join("; ", reasons));
		}
		return waitingFor.isEmpty() ? Check.MATCHED : new Check(Status.WAITING, String.join("; ", waitingFor));
	}

	private void checkAmount(ShopOrder order, List<ProviderTransaction> payments, Set<String> reasons) {
		Money paid = payments.stream().map(ProviderTransaction::gross).reduce(Money::plus).orElseThrow();
		Money difference = order.amount().minus(paid);
		if (difference.isZero()) {
			return;
		}
		String reason = "The order is " + order.amount() + " but " + payments.getFirst().provider() + " reports " + paid;
		if (payments.size() > 1 && difference.isNegative()) {
			addProblem(ProblemType.PAID_TWICE, order.provider(), order.reference(), paid.minus(order.amount()), reason);
		}
		else {
			addProblem(ProblemType.WRONG_AMOUNT, order.provider(), order.reference(), difference, reason);
		}
		reasons.add(reason);
	}

	private void checkFee(ProviderTransaction payment, Set<String> reasons) {
		Money agreedFee = payment.gross().feeAt(contracts.get(payment.provider()).agreedFeeBasisPoints());
		if (!payment.fee().equals(agreedFee)) {
			String reason = "The fee is " + payment.fee() + " but the agreed fee is " + agreedFee;
			addProblem(ProblemType.FEE_DIFFERENCE, payment.provider(), payment.orderRef(),
					payment.fee().minus(agreedFee), reason);
			reasons.add(reason);
		}
	}

	/** Looks at the payments that no order used. Their fee is still checked. */
	private void checkPaymentsWithoutAnOrder() {
		for (ProviderTransaction payment : transactions) {
			if (!paymentsByOrder.getOrDefault(new Key(payment.provider(), payment.orderRef()), List.of())
					.contains(payment)) {
				continue;
			}
			checkFee(payment, new HashSet<>());
			if (hasFileFor(ShopOrder.class, null, payment.date())) {
				addProblem(ProblemType.UNKNOWN_ORDER, payment.provider(), payment.reference(), payment.gross(),
						"The shop has no " + payment.provider() + " order " + payment.orderRef());
			}
			else {
				waiting.add(new Waiting(payment.provider(), payment.reference(),
						"No uploaded order file covers " + payment.date()));
			}
		}
	}

	private void checkUnusedCredits() {
		for (BankCredit credit : credits) {
			if (usedCredits.contains(credit)) {
				continue;
			}
			ProviderContract provider = contracts.values().stream()
					.filter(contract -> mentions(credit, contract.name()))
					.findFirst()
					.orElse(null);
			if (provider != null && !hasFileFor(ProviderTransaction.class, provider.name(),
					credit.date().minusDays(provider.payoutDays()))) {
				waiting.add(new Waiting("Bank", credit.reference(), "No uploaded " + provider.name() + " report covers "
						+ credit.date().minusDays(provider.payoutDays())));
			}
			else {
				addProblem(ProblemType.UNKNOWN_BANK_CREDIT, "Bank", credit.reference(), credit.amount(),
						"No payout belongs to this credit: " + credit.description());
			}
		}
	}

	/** True if a file has records on both sides of the day. Without such a file, "missing" proves nothing. */
	private boolean hasFileFor(Class<? extends Entry> kind, String source, LocalDate day) {
		return periods.stream().anyMatch(period -> period.kind() == kind
				&& (source == null || period.source().equalsIgnoreCase(source))
				&& !day.isBefore(period.from()) && !day.isAfter(period.to()));
	}

	private static Period periodOf(ImportedFile file) {
		List<LocalDate> days = file.entries().stream().map(Entry::date).sorted().toList();
		return new Period(file.entries().getFirst().getClass(), file.sourceName(), days.getFirst(), days.getLast());
	}

	/** Looks for whole words, so that DP-1 is not found inside DP-10. */
	private static boolean mentions(BankCredit credit, String word) {
		return Arrays.stream(credit.description().split("\\s+")).anyMatch(word::equalsIgnoreCase);
	}

	/** The shop writes DEMOPAY. People should read DemoPay, as everywhere else. */
	private String nameOf(String provider) {
		return contracts.keySet().stream().filter(provider::equalsIgnoreCase).findFirst().orElse(provider);
	}

	private void addProblem(ProblemType type, String source, String reference, Money amount, String explanation) {
		problems.add(new Problem(type, source, reference, amount, explanation));
	}

	private static Money amountOf(Entry entry) {
		return switch (entry) {
			case ShopOrder order -> order.amount();
			case ProviderTransaction transaction -> transaction.gross();
			case BankCredit credit -> credit.amount();
		};
	}

	private static int count(List<PaymentLine> payments, Status status) {
		return (int) payments.stream().filter(payment -> payment.status() == status).count();
	}

}
