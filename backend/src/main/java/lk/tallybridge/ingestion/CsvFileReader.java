package lk.tallybridge.ingestion;

import java.io.IOException;
import java.io.StringReader;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.List;

import lk.tallybridge.ingestion.FileFormat.Column;
import lk.tallybridge.money.Money;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;

/** Reads a CSV file and checks every cell. It does not touch the database. */
final class CsvFileReader {

	static final DateTimeFormatter DAY_FIRST = DateTimeFormatter.ofPattern("dd/MM/uuuu")
			.withResolverStyle(ResolverStyle.STRICT);
	private static final int DATE_LENGTH = 10;
	/** Blank lines are kept while reading, so that our row numbers match the ones Excel shows. */
	private static final CSVFormat CSV = CSVFormat.DEFAULT.builder().setIgnoreEmptyLines(false).get();

	private CsvFileReader() {
	}

	/**
	 * One row of the file.
	 *
	 * @param number  the row number Excel shows; the header is row 1
	 * @param content the row exactly as it was in the file
	 * @param error   what is wrong with the row, or null if it is fine
	 */
	record Row(int number, String content, String error) {
	}

	/** Returns every row, good or bad. Throws if the file as a whole cannot be used. */
	static List<Row> read(byte[] file, FileFormat format, String currency) {
		String text = decode(file);
		List<CSVRecord> records = parse(text);
		if (records.isEmpty() || !header(records.getFirst()).equals(format.header())) {
			throw new InvalidUploadException("The first row must be: " + String.join(",", format.header()));
		}

		List<Row> rows = new ArrayList<>();
		for (int i = 1; i < records.size(); i++) {
			int start = (int) records.get(i).getCharacterPosition();
			int end = i + 1 < records.size() ? (int) records.get(i + 1).getCharacterPosition() : text.length();
			String content = text.substring(start, end).stripTrailing();
			if (!content.isEmpty()) {
				rows.add(new Row(i + 1, content, findError(records.get(i), format, currency)));
			}
		}
		if (rows.isEmpty()) {
			throw new InvalidUploadException("The file has no rows");
		}
		return rows;
	}

	/** Splits one saved row into its cells. */
	static List<String> cells(String content) {
		return parse(content).getFirst().toList();
	}

	private static String decode(byte[] file) {
		String text;
		try {
			text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(file)).toString();
		}
		catch (CharacterCodingException ex) {
			throw new InvalidUploadException("The file is not a UTF-8 text file. Save it as CSV UTF-8 and try again");
		}
		if (text.indexOf('\0') >= 0) {
			throw new InvalidUploadException("The file is not a text file");
		}
		// Excel puts an invisible mark at the start of UTF-8 files.
		return text.startsWith("\uFEFF") ? text.substring(1) : text;
	}

	private static List<CSVRecord> parse(String text) {
		try (CSVParser parser = CSVParser.parse(new StringReader(text), CSV)) {
			return parser.getRecords();
		}
		catch (IOException | UncheckedIOException ex) {
			throw new InvalidUploadException("The file is not valid CSV. Check for a missing quotation mark");
		}
	}

	private static List<String> header(CSVRecord record) {
		return record.stream().map(String::strip).toList();
	}

	private static String findError(CSVRecord record, FileFormat format, String currency) {
		List<Column> columns = format.columns();
		if (record.size() != columns.size()) {
			return "expected " + columns.size() + " columns but found " + record.size();
		}
		List<String> errors = new ArrayList<>();
		for (int i = 0; i < columns.size(); i++) {
			String problem = findProblem(record.get(i), columns.get(i).type(), currency);
			if (problem != null) {
				errors.add(columns.get(i).name() + " " + problem);
			}
		}
		return errors.isEmpty() ? null : String.join("; ", errors);
	}

	private static String findProblem(String value, Column.Type type, String currency) {
		if (value.isBlank()) {
			return "is empty";
		}
		return switch (type) {
			case TEXT -> null;
			case ISO_DATE -> isDate(value, DateTimeFormatter.ISO_LOCAL_DATE) ? null : "must be a date like 2026-11-30";
			case DAY_FIRST_DATE -> isDate(value, DAY_FIRST) ? null : "must be a date like 30/11/2026";
			case AMOUNT -> isAmount(value, currency) ? null : "must be an amount like 1500.00";
			case CURRENCY -> value.equals(currency) ? null : "must be " + currency;
			case PAYMENT_OR_REFUND -> List.of("PAYMENT", "REFUND").contains(value) ? null : "must be PAYMENT or REFUND";
			case SALE_OR_REFUND -> List.of("SALE", "REFUND").contains(value) ? null : "must be SALE or REFUND";
		};
	}

	/** Refuses years with more than four digits. Java can read them, but cannot always calculate with them. */
	private static boolean isDate(String value, DateTimeFormatter format) {
		if (value.length() != DATE_LENGTH) {
			return false;
		}
		try {
			LocalDate.parse(value, format);
			return true;
		}
		catch (DateTimeException ex) {
			return false;
		}
	}

	/**
	 * Refuses 1.5E+04, because Excel drops digits when it writes amounts that way. Amounts of ten billion or more are
	 * refused too, so that adding up many files can never be too big for a long.
	 */
	private static boolean isAmount(String value, String currency) {
		if (!value.matches("-?[0-9]{1,10}(\\.[0-9]+)?")) {
			return false;
		}
		try {
			Money.of(value, currency);
			return true;
		}
		catch (ArithmeticException ex) {
			return false;
		}
	}

}
