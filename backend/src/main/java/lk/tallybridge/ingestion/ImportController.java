package lk.tallybridge.ingestion;

import java.io.IOException;

import lk.tallybridge.ingestion.ImportResult.Status;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Receives uploaded files. */
@RestController
@RequestMapping("/api/imports")
class ImportController {

	private final ImportService importService;
	private final boolean uploadsAllowed;

	ImportController(ImportService importService, @Value("${tallybridge.uploads-allowed:true}") boolean uploadsAllowed) {
		this.importService = importService;
		this.uploadsAllowed = uploadsAllowed;
	}

	/** 201 = saved, 200 = we already had this file, 422 = the file has bad rows, 403 = uploads are off. */
	@PostMapping
	ResponseEntity<?> upload(@RequestParam String source, @RequestParam MultipartFile file)
			throws IOException {
		if (!uploadsAllowed) {
			return ResponseEntity.of(ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN,
					"Uploads are switched off in the online demo")).build();
		}
		String fileName = file.getOriginalFilename();
		if (fileName == null || fileName.isBlank()) {
			throw new InvalidUploadException("The file needs a name");
		}
		ImportResult result = importService.importFile(source, fileName, file.getBytes());
		return ResponseEntity.status(statusFor(result)).body(result);
	}

	private static HttpStatus statusFor(ImportResult result) {
		if (result.status() == Status.FAILED) {
			return HttpStatus.UNPROCESSABLE_CONTENT;
		}
		return result.alreadyImported() ? HttpStatus.OK : HttpStatus.CREATED;
	}

	@ExceptionHandler
	ProblemDetail handle(InvalidUploadException ex) {
		return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
	}

}
