package com.meucofrinho.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "PdfDocument")
public class PdfDocumentPlugin extends Plugin {
    private File temporaryFile(PluginCall call) {
        String token = call.getString("token");
        if (token == null || !token.matches("cofrinho-report-[0-9]+\\.pdf")) return null;
        return new File(getContext().getCacheDir(), token);
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        try {
            File file = File.createTempFile("cofrinho-report-", ".pdf", getContext().getCacheDir());
            call.resolve(new JSObject().put("token", file.getName()));
        } catch (IOException error) {
            call.reject("Não foi possível preparar o PDF.", error);
        }
    }

    @PluginMethod
    public void append(PluginCall call) {
        File file = temporaryFile(call);
        String data = call.getString("data");
        if (file == null || !file.isFile() || data == null || data.length() > 262144) {
            call.reject("O trecho do PDF é inválido.");
            return;
        }
        try (FileOutputStream output = new FileOutputStream(file, true)) {
            output.write(Base64.decode(data, Base64.DEFAULT));
        } catch (Exception error) {
            call.reject("Não foi possível preparar o arquivo PDF.", error);
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void discard(PluginCall call) {
        File file = temporaryFile(call);
        if (file != null && file.isFile()) file.delete();
        call.resolve();
    }

    @PluginMethod
    public void save(PluginCall call) {
        String filename = call.getString("filename");
        File file = temporaryFile(call);
        if (filename == null || !filename.matches("cofrinho-pro-relatorio-[0-9]{4}-[0-9]{2}\\.pdf")
                || file == null || !file.isFile() || file.length() == 0) {
            call.reject("Arquivo PDF inválido.");
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/pdf");
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        try {
            startActivityForResult(call, intent, "onDocumentChosen");
        } catch (Exception error) {
            call.reject("O Android não conseguiu abrir o seletor de arquivos.", error);
        }
    }

    @ActivityCallback
    private void onDocumentChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        File file = temporaryFile(call);
        if (file == null || !file.isFile()) {
            call.reject("O PDF temporário não está disponível.");
            return;
        }
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Intent response = result.getData();
        Uri uri = response == null ? null : response.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.reject("O Android não retornou um arquivo para salvar.");
            return;
        }

        new Thread(() -> {
            try {
                try (FileInputStream input = new FileInputStream(file);
                     OutputStream output = getContext().getContentResolver().openOutputStream(uri, "w")) {
                    if (output == null) throw new IOException("Arquivo indisponível.");
                    byte[] buffer = new byte[8192];
                    int count;
                    while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                }
                call.resolve(new JSObject().put("saved", true));
            } catch (Exception error) {
                call.reject("Não foi possível gravar o PDF no local selecionado.", error);
            }
        }, "CofrinhoPdfWriter").start();
    }
}
