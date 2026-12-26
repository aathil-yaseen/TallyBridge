package lk.tallybridge.sampledata;

import java.io.IOException;
import java.nio.file.Path;
import java.time.YearMonth;

/** Run this to create the sample files. It needs no database. */
public final class GenerateSampleData {

	private GenerateSampleData() {
	}

	/** The sample month that the README describes. It is the same every time. */
	public static SampleData november() {
		return SampleDataGenerator.generate(new SampleDataSpec(YearMonth.of(2026, 11), 10, 3, 2026));
	}

	public static void main(String[] args) throws IOException {
		Path folder = Path.of(args.length > 0 ? args[0] : "../sample-data").toAbsolutePath().normalize();
		SampleData data = november();
		SampleDataFiles.write(data, folder);

		System.out.println("Orders         : " + data.orders().size());
		System.out.println("Provider rows  : " + data.reportLines().size());
		System.out.println("Bank credits   : " + data.bankLines().size());
		System.out.println("Hidden faults  : " + data.answerKey().size());
		System.out.println("Saved in       : " + folder);
	}

}
