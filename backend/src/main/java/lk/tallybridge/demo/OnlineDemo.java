package lk.tallybridge.demo;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import lk.tallybridge.ingestion.ImportService;
import lk.tallybridge.sampledata.GenerateSampleData;
import lk.tallybridge.sampledata.SampleDataFiles;

import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.util.FileSystemUtils;

/**
 * Gives every start of the online demo the same fresh sample data. Anybody can write in the demo, so what visitors
 * left behind is removed.
 */
@Configuration
@Profile("online")
class OnlineDemo {

	private static final Map<String, String> FILES_BY_SOURCE = Map.of(
			"Demo Shop", SampleDataFiles.ORDERS,
			"DemoPay", SampleDataFiles.DEMOPAY_REPORT,
			"QuickPay", SampleDataFiles.QUICKPAY_REPORT,
			"Demo Bank", SampleDataFiles.BANK_STATEMENT);

	@Bean
	FlywayMigrationStrategy emptyTheDatabaseFirst() {
		return flyway -> {
			flyway.clean();
			flyway.migrate();
		};
	}

	@Bean
	ApplicationRunner loadSampleData(ImportService imports) {
		return args -> {
			Path folder = Files.createTempDirectory("tallybridge-demo");
			try {
				SampleDataFiles.write(GenerateSampleData.november(), folder);
				for (Map.Entry<String, String> file : FILES_BY_SOURCE.entrySet()) {
					imports.importFile(file.getKey(), file.getValue(), Files.readAllBytes(folder.resolve(file.getValue())));
				}
			}
			finally {
				FileSystemUtils.deleteRecursively(folder);
			}
		};
	}

}
