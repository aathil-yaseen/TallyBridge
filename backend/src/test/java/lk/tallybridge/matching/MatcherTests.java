package lk.tallybridge.matching;

import java.time.LocalDate;
import java.util.List;

import lk.tallybridge.ingestion.ImportedFile;
import lk.tallybridge.ingestion.ImportedFile.BankCredit;
import lk.tallybridge.ingestion.ImportedFile.Entry;
import lk.tallybridge.ingestion.ImportedFile.ProviderTransaction;
import lk.tallybridge.ingestion.ImportedFile.ShopOrder;
import lk.tallybridge.ingestion.ProviderContract;
import lk.tallybridge.matching.MatchingReport.PaymentLine;
import lk.tallybridge.matching.MatchingReport.Status;
import lk.tallybridge.money.Money;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** One order of 1,000 with a 3% fee, so the bank should receive 970 on the next day. */
class MatcherTests {

	private static final LocalDate DAY_1 = LocalDate.of(2026, 11, 1);
	private static final LocalDate DAY_2 = DAY_1.plusDays(1);

	private static final ShopOrder ORDER = new ShopOrder("ORD-1", DAY_1, "DEMOPAY", lkr("1000.00"));
	private static final ProviderTransaction PAYMENT = payment("TXN-1", "ORD-1", "1000.00", "30.00");
	private static final BankCredit CREDIT = credit("BNK-1", DAY_2, "DEMOPAY DP-1", "970.00");

	@Test
	void matchesWhenShopProviderAndBankAgree() {
		MatchingReport report = match(shop(ORDER), report(PAYMENT), bank(CREDIT));

		assertThat(report.payments()).containsExactly(
				new PaymentLine("ORD-1", DAY_1, "DEMOPAY", lkr("1000.00"), Status.MATCHED, null));
		assertThat(report.problems()).isEmpty();
		assertThat(report.waiting()).isEmpty();
	}

	@Test
	void subtractsRefundsFromThePayout() {
		ProviderTransaction refund = new ProviderTransaction("TXN-2", DAY_1, "DemoPay", true, "ORD-0", lkr("-200.00"),
				lkr("0.00"), "DP-1");

		MatchingReport report = match(shop(ORDER), report(PAYMENT, refund),
				bank(credit("BNK-1", DAY_2, "DEMOPAY DP-1", "770.00")));

		assertThat(statuses(report)).containsExactly(Status.MATCHED);
		assertThat(report.problems()).isEmpty();
	}

	@Test
	void addsUpAPayoutThatArrivesInTwoParts() {
		MatchingReport report = match(shop(ORDER), report(PAYMENT), bank(
				credit("BNK-1", DAY_2, "DEMOPAY DP-1", "900.00"), credit("BNK-2", DAY_2, "DEMOPAY DP-1", "70.00")));

		assertThat(statuses(report)).containsExactly(Status.MATCHED);
		assertThat(report.problems()).isEmpty();
	}

	@Test
	void findsABankCreditWithTheWrongAmount() {
		MatchingReport report = match(shop(ORDER), report(PAYMENT),
				bank(credit("BNK-1", DAY_2, "DEMOPAY DP-1", "960.00")));

		assertThat(statuses(report)).containsExactly(Status.UNMATCHED);
		assertThat(problems(report)).containsExactly("WRONG_BANK_AMOUNT DP-1 LKR 10.00");
	}

	/** The example in the README: 3.5% was taken instead of the agreed 3%, so 75 is missing. */
	@Test
	void findsAFeeThatIsHigherThanAgreed() {
		ShopOrder order = new ShopOrder("ORD-1", DAY_1, "DEMOPAY", lkr("15000.00"));
		ProviderTransaction refund = new ProviderTransaction("TXN-2", DAY_1, "DemoPay", true, "ORD-0",
				lkr("-2000.00"), lkr("0.00"), "DP-1");

		MatchingReport report = match(shop(order), report(payment("TXN-1", "ORD-1", "15000.00", "525.00"), refund),
				bank(credit("BNK-1", DAY_2, "DEMOPAY DP-1", "12475.00")));

		assertThat(statuses(report)).containsExactly(Status.UNMATCHED);
		assertThat(problems(report)).containsExactly("FEE_DIFFERENCE ORD-1 LKR 75.00");
		assertThat(report.payments().getFirst().reason()).isEqualTo("The fee is LKR 525.00 but the agreed fee is LKR 450.00");
	}

	@Test
	void latePayoutIsAProblemButThePaymentStillMatches() {
		MatchingReport report = match(shop(ORDER), report(PAYMENT),
				bank(credit("BNK-1", DAY_2.plusDays(1), "DEMOPAY DP-1", "970.00")));

		assertThat(statuses(report)).containsExactly(Status.MATCHED);
		assertThat(problems(report)).containsExactly("LATE_PAYOUT DP-1 LKR 970.00");
	}

	@Test
	void findsACustomerWhoPaidTwice() {
		MatchingReport report = match(shop(ORDER), report(PAYMENT, payment("TXN-2", "ORD-1", "1000.00", "30.00")),
				bank(credit("BNK-1", DAY_2, "DEMOPAY DP-1", "1940.00")));

		assertThat(statuses(report)).containsExactly(Status.UNMATCHED);
		assertThat(problems(report)).containsExactly("PAID_TWICE ORD-1 LKR 1000.00");
	}

	@Test
	void findsAPaymentForAnOrderTheShopDoesNotHave() {
		MatchingReport report = match(shop(ORDER), report(PAYMENT, payment("TXN-2", "ORD-9", "100.00", "3.00")),
				bank(credit("BNK-1", DAY_2, "DEMOPAY DP-1", "1067.00")));

		assertThat(statuses(report)).containsExactly(Status.MATCHED);
		assertThat(problems(report)).containsExactly("UNKNOWN_ORDER TXN-2 LKR 100.00");
	}

	@Test
	void doesNotAcceptAPaymentFromAnotherProvider() {
		ShopOrder quickPayOrder = new ShopOrder("ORD-1", DAY_1, "QUICKPAY", lkr("1000.00"));

		MatchingReport report = match(shop(quickPayOrder), report(PAYMENT), bank(CREDIT));

		assertThat(statuses(report)).containsExactly(Status.WAITING);
		assertThat(problems(report)).containsExactly("UNKNOWN_ORDER TXN-1 LKR 1000.00");
	}

	@Test
	void doesNotMistakeOnePayoutReferenceForAnother() {
		MatchingReport report = match(shop(ORDER), report(PAYMENT),
				bank(credit("BNK-1", DAY_2, "DEMOPAY DP-10", "970.00")));

		assertThat(problems(report)).containsExactlyInAnyOrder("MISSING_BANK_CREDIT DP-1 LKR 970.00",
				"UNKNOWN_BANK_CREDIT BNK-1 LKR 970.00");
	}

	@Test
	void waitsInsteadOfBlamingAnyoneWhenAFileIsMissing() {
		MatchingReport onlyShop = match(shop(ORDER));
		assertThat(onlyShop.payments().getFirst().reason()).isEqualTo("No uploaded DemoPay report covers 2026-11-01");

		MatchingReport noBank = match(shop(ORDER), report(PAYMENT));
		assertThat(noBank.payments().getFirst().reason()).isEqualTo("No uploaded bank statement covers 2026-11-02");

		MatchingReport onlyReport = match(report(PAYMENT));
		assertThat(onlyReport.waiting()).extracting(MatchingReport.Waiting::reference).containsExactly("TXN-1");

		MatchingReport onlyBank = match(bank(CREDIT));
		assertThat(onlyBank.waiting()).extracting(MatchingReport.Waiting::reference).containsExactly("BNK-1");

		assertThat(List.of(onlyShop, noBank)).allSatisfy(report -> assertThat(statuses(report)).containsExactly(Status.WAITING));
		assertThat(List.of(onlyShop, noBank, onlyReport, onlyBank))
				.allSatisfy(report -> assertThat(report.problems()).isEmpty());
	}

	@Test
	void countsARowOnceWhenTwoFilesBothContainIt() {
		MatchingReport report = match(shop(ORDER), shop(ORDER), report(PAYMENT), report(PAYMENT), bank(CREDIT), bank(CREDIT));

		assertThat(statuses(report)).containsExactly(Status.MATCHED);
		assertThat(report.problems()).isEmpty();
	}

	@Test
	void reportsARowThatIsTwiceInOneFileAndCountsItOnce() {
		MatchingReport report = match(shop(ORDER), report(PAYMENT, PAYMENT), bank(CREDIT));

		assertThat(statuses(report)).containsExactly(Status.MATCHED);
		assertThat(problems(report)).containsExactly("DUPLICATE_IN_REPORT TXN-1 LKR 1000.00");
	}

	@Test
	void usesTheNewestFileWhenTwoFilesDisagreeAndSaysSo() {
		MatchingReport report = match(shop(ORDER), report(payment("TXN-1", "ORD-1", "900.00", "27.00")), report(PAYMENT),
				bank(CREDIT));

		assertThat(statuses(report)).containsExactly(Status.MATCHED);
		assertThat(problems(report)).containsExactly("CONFLICTING_ROWS TXN-1 LKR 1000.00");
	}

	@Test
	void givesAnEmptyReportWhenNothingIsUploaded() {
		assertThat(match().summary()).isEqualTo(new MatchingReport.Summary(0, 0, 0, 0, 0));
	}

	private static MatchingReport match(ImportedFile... files) {
		return Matcher.match(List.of(files),
				List.of(new ProviderContract("DemoPay", 300, 1), new ProviderContract("QuickPay", 300, 1)));
	}

	private static List<Status> statuses(MatchingReport report) {
		return report.payments().stream().map(PaymentLine::status).toList();
	}

	private static List<String> problems(MatchingReport report) {
		return report.problems().stream()
				.map(problem -> problem.type() + " " + problem.reference() + " " + problem.amount())
				.toList();
	}

	private static ImportedFile shop(Entry... entries) {
		return new ImportedFile(1, "Demo Shop", List.of(entries));
	}

	private static ImportedFile report(Entry... entries) {
		return new ImportedFile(2, "DemoPay", List.of(entries));
	}

	private static ImportedFile bank(Entry... entries) {
		return new ImportedFile(3, "Demo Bank", List.of(entries));
	}

	private static ProviderTransaction payment(String reference, String orderRef, String gross, String fee) {
		return new ProviderTransaction(reference, DAY_1, "DemoPay", false, orderRef, lkr(gross), lkr(fee), "DP-1");
	}

	private static BankCredit credit(String reference, LocalDate date, String description, String amount) {
		return new BankCredit(reference, date, description, lkr(amount));
	}

	private static Money lkr(String amount) {
		return Money.of(amount, "LKR");
	}

}
