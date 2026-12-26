package lk.tallybridge.sampledata;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

import lk.tallybridge.sampledata.SampleData.ReportLine;
import lk.tallybridge.sampledata.SampleData.TransactionType;

/** Saves sample data as the CSV files a shop would really receive. */
public final class SampleDataFiles {

	public static final String ORDERS = "orders.csv";
	public static final String DEMOPAY_REPORT = "demopay-report.csv";
	public static final String QUICKPAY_REPORT = "quickpay-report.csv";
	public static final String BANK_STATEMENT = "bank-statement.csv";
	public static final String ANSWER_KEY = "answer-key.csv";

	private static final DateTimeFormatter DAY_FIRST = DateTimeFormatter.ofPattern("dd/MM/yyyy");

	private SampleDataFiles() {
	}

	public static void write(SampleData data, Path folder) throws IOException {
		Files.createDirectories(folder);

		writeCsv(folder.resolve(ORDERS), "order_ref,order_date,provider,amount,currency",
				data.orders().stream()
						.map(o -> row(o.orderRef(), o.date(), o.provider(), o.amount().amount(),
								o.amount().currency()))
						.toList());

		writeCsv(folder.resolve(DEMOPAY_REPORT),
				"transaction_id,type,order_ref,transaction_date,gross,fee,net,currency,payout_ref",
				linesFrom(data, Provider.DEMOPAY)
						.map(r -> row(r.transactionId(), r.type(), r.orderRef(), r.date(), r.gross().amount(),
								r.fee().amount(), r.net().amount(), r.gross().currency(), r.payoutRef()))
						.toList());

		// QuickPay uses other column names, writes the day first and does not give the net amount.
		writeCsv(folder.resolve(QUICKPAY_REPORT), "reference,kind,paid_on,shop_order,amount,charge,currency,settlement",
				linesFrom(data, Provider.QUICKPAY)
						.map(r -> row(r.transactionId(), r.type() == TransactionType.PAYMENT ? "SALE" : "REFUND",
								r.date().format(DAY_FIRST), r.orderRef(), r.gross().amount(), r.fee().amount(),
								r.gross().currency(), r.payoutRef()))
						.toList());

		writeCsv(folder.resolve(BANK_STATEMENT), "bank_ref,credit_date,description,amount,currency",
				data.bankLines().stream()
						.map(b -> row(b.bankRef(), b.date(), b.description(), b.amount().amount(), b.amount().currency()))
						.toList());

		writeCsv(folder.resolve(ANSWER_KEY), "fault_type,reference,amount,currency",
				data.answerKey().stream()
						.map(f -> row(f.type(), f.reference(), f.amount().amount(), f.amount().currency()))
						.toList());
	}

	private static Stream<ReportLine> linesFrom(SampleData data, Provider provider) {
		return data.reportLines().stream().filter(line -> line.provider() == provider);
	}

	private static void writeCsv(Path file, String header, List<String> rows) throws IOException {
		List<String> lines = new ArrayList<>();
		lines.add(header);
		lines.addAll(rows);
		Files.writeString(file, String.join("\n", lines) + "\n");
	}

	/** Our made-up values never need quoting. Fail loudly if that stops being true. */
	private static String row(Object... values) {
		List<String> cells = new ArrayList<>();
		for (Object value : values) {
			String cell = value.toString();
			if (cell.contains(",") || cell.contains("\"") || cell.contains("\n")) {
				throw new IllegalArgumentException("Value needs CSV quoting: " + cell);
			}
			cells.add(cell);
		}
		return String.join(",", cells);
	}

}
